import { type APIRequestContext, expect, type Page, test } from "@playwright/test";
import {
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  subscribe,
} from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 8b slices 1, 2 and 6: an AI app connects through our sign-in and consent screen,
// calls the MCP Worker with its token, and the person changes or removes it in Account. The app here is a client row the test writes
// itself (as @better-auth/cimd would after fetching a metadata document), so production
// code has no test-only way in. Its redirect URI goes nowhere: the test catches the
// browser there and takes the code, as the app would. Runs in Chromium because Better
// Auth answers the authorize step with a redirect only to a real navigation.

// The MCP Worker's local build (playwright.config.ts); secrets/.env MCP_URL names it.
const MCP = "http://localhost:4303";
const RESOURCE = `${MCP}/mcp`;
const ISSUER = `${app}/api/auth`;
const REDIRECT = "http://127.0.0.1:8976/callback";

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

async function newApp(): Promise<string> {
  const clientId = `e2e-mcp-${crypto.randomUUID()}`;
  await query(
    `insert into oauth_client (id, client_id, name, redirect_uris, token_endpoint_auth_method,
       grant_types, response_types, require_pkce, created_at, updated_at)
     values ($1, $2, 'E2E app', $3, 'none', '{authorization_code,refresh_token}', '{code}', true,
       now(), now())`,
    [crypto.randomUUID(), clientId, [REDIRECT]],
  );
  await query(
    `insert into oauth_resource (id, identifier, name, created_at, updated_at)
     values ($1, $2, 'Papertwig MCP', now(), now()) on conflict (identifier) do nothing`,
    [crypto.randomUUID(), RESOURCE],
  );
  await query(
    `insert into oauth_client_resource (id, client_id, resource_id, created_at)
     values ($1, $2, $3, now())`,
    [crypto.randomUUID(), clientId, RESOURCE],
  );
  return clientId;
}

async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

function authorizeUrl(clientId: string, challenge: string, scope = "read offline_access"): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    scope,
    state: "e2e-state",
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  });
  return `${ISSUER}/oauth2/authorize?${params}`;
}

/** Waits for the browser to reach the app's redirect URI and returns its query. */
async function caughtRedirect(page: Page): Promise<URLSearchParams> {
  let resolve: (url: URL) => void = () => {};
  const caught = new Promise<URL>((r) => {
    resolve = r;
  });
  await page.route(`${REDIRECT}**`, async (route) => {
    resolve(new URL(route.request().url()));
    await route.fulfill({ body: "done" });
  });
  return (await caught).searchParams;
}

async function token(request: APIRequestContext, form: Record<string, string>) {
  return request.post(`${ISSUER}/oauth2/token`, { form: { ...form, resource: RESOURCE } });
}

/** One MCP request to the Worker, as a 2025-era client sends it; the answer's JSON. */
async function mcp(
  request: APIRequestContext,
  accessToken: string | null,
  tool?: string,
  args: Record<string, unknown> = {},
) {
  const res = await request.post(RESOURCE, {
    headers: {
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    data: tool
      ? { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }
      : { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  });
  const text = await res.text();
  const data = text.startsWith("{")
    ? text
    : (text.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6);
  return { status: res.status(), headers: res.headers(), body: data ? JSON.parse(data) : null };
}

/** A person with a workspace on Starter, signed out again, and their address. */
async function starterAccount(page: Page): Promise<string> {
  const email = uniqueEmail("e2e-mcp");
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  await subscribe(page, "starter");
  await page.context().clearCookies();
  return email;
}

test("an AI app connects by magic link, then is changed and disconnected in Account", async ({
  page,
  request, // no cookies: the app calls the token endpoint from its own server
}) => {
  test.slow();
  const email = await starterAccount(page);
  const clientId = await newApp();
  const { verifier, challenge } = await pkce();

  // Signed out: the app's authorize request lands on our sign-in page, which keeps it.
  await page.goto(authorizeUrl(clientId, challenge));
  await expect(page).toHaveURL(/\/sign-in\?.*sig=/);
  await expect(page.getByText(`Sign in to connect ${clientId} to Papertwig.`)).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  // A reload while waiting keeps the app's request too.
  await expect(page).toHaveURL(/\/sign-in\?sent=1&.*sig=/);

  // The link resumes the authorize step, which goes on to the consent screen.
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(/\/connect\?/);
  await expect(page.getByRole("heading", { level: 1, name: clientId })).toBeVisible();
  await expect(page.getByText("It calls itself “E2E app”.")).toBeVisible();
  await expect(page.getByText(/See your projects, forms/)).toBeVisible();
  const workspace = page.getByRole("checkbox", { name: "My workspace" });
  await expect(workspace).toBeChecked(); // the only one it may reach
  const redirect = caughtRedirect(page);
  await page.getByRole("button", { name: "Allow" }).click();
  const params = await redirect;
  expect(params.get("state")).toBe("e2e-state");
  const code = params.get("code") ?? "";
  expect(code).not.toBe("");

  const issued = await token(request, {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT,
    client_id: clientId,
    code_verifier: verifier,
  });
  expect(issued.status()).toBe(200);
  const tokens = (await issued.json()) as { access_token: string; refresh_token: string };
  expect(tokens.refresh_token).toBeTruthy();

  // The MCP Worker: without a token it says where to sign in and what to ask for.
  const signedOut = await mcp(request, null);
  expect(signedOut.status).toBe(401);
  expect(signedOut.headers["www-authenticate"]).toContain(
    `resource_metadata="${MCP}/.well-known/oauth-protected-resource/mcp"`,
  );
  expect(signedOut.headers["www-authenticate"]).toContain('scope="read offline_access"');
  const metadata = await request.get(`${MCP}/.well-known/oauth-protected-resource/mcp`);
  expect(await metadata.json()).toMatchObject({
    resource: RESOURCE,
    authorization_servers: [ISSUER],
  });
  // With it, list_workspaces names the ticked workspace.
  const listed = await mcp(request, tokens.access_token, "list_workspaces");
  expect(listed.status).toBe(200);
  const workspaces = JSON.parse(listed.body.result.content[0].text).workspaces;
  expect(workspaces).toEqual([{ id: expect.any(String), name: "My workspace", role: "owner" }]);
  // A read tool (slice 3) runs in that workspace, the only one ticked: a new account has
  // no project yet.
  const projects = await mcp(request, tokens.access_token, "list_projects");
  expect(projects.status).toBe(200);
  expect(JSON.parse(projects.body.result.content[0].text)).toEqual({ projects: [] });

  // Account lists it with its workspace; unticking the last one is refused.
  await page.goto(`${app}/dashboard/account`, { waitUntil: "networkidle" });
  const apps = page.getByRole("region", { name: "Connected AI apps" });
  await expect(apps.getByText(clientId, { exact: true })).toBeVisible();
  await expect(apps.getByText(/Connected just now\. Can read\./)).toBeVisible();
  const tick = apps.getByRole("checkbox", { name: "My workspace" });
  await expect(tick).toBeChecked();
  await tick.uncheck();
  await apps.getByRole("button", { name: "Save workspaces" }).click();
  await expect(apps.getByText("Tick at least one workspace, or disconnect the app.")).toBeVisible();
  await tick.check();
  await apps.getByRole("button", { name: "Save workspaces" }).click();
  await expect(apps.getByText("Saved")).toBeVisible();

  // Disconnect: the refresh token stops working and the access token is refused at once.
  await apps.getByRole("button", { name: `Disconnect ${clientId}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(`Disconnect ${clientId}?`)).toBeVisible();
  await dialog.getByRole("button", { name: "Disconnect" }).click();
  await expect(apps.getByText("No AI apps connected")).toBeVisible();
  const refreshed = await token(request, {
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
    client_id: clientId,
  });
  expect(refreshed.status()).toBeGreaterThanOrEqual(400);
  expect((await mcp(request, tokens.access_token, "list_workspaces")).status).toBe(401);
  const left = await query(
    `select (select count(*) from oauth_refresh_token where client_id = $1)::int as refresh,
            (select count(*) from mcp_connection_workspace where client_id = $1)::int as ticks`,
    [clientId],
  );
  expect(left).toEqual([{ refresh: 0, ticks: 0 }]);
});

test("on Free the consent screen offers no workspace and Deny returns access_denied", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  const email = uniqueEmail("e2e-mcp-free");
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);

  const clientId = await newApp();
  const { challenge } = await pkce();
  // Signed in already: straight to the consent screen.
  await page.goto(authorizeUrl(clientId, challenge));
  await expect(page).toHaveURL(/\/connect\?/);
  const workspace = page.getByRole("checkbox", { name: /My workspace/ });
  await expect(workspace).toBeDisabled();
  await expect(page.getByText("Needs the Starter or Pro plan.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  const redirect = caughtRedirect(page);
  await page.getByRole("button", { name: "Deny" }).click();
  expect((await redirect).get("error")).toBe("access_denied");
  const rows = await query("select 1 from oauth_consent where client_id = $1", [clientId]);
  expect(rows).toEqual([]);
});

test("a changed or stale request shows the expired page, not the consent screen", async ({
  page,
}) => {
  await page.goto(`${app}/connect?client_id=x&sig=forged&ba_param=client_id&ba_param=ba_param`);
  await expect(page.getByRole("heading", { name: "This request has expired" })).toBeVisible();
});

test("a draft an AI app saves shows in Account under that app", async ({ page, request }) => {
  test.slow();
  const email = await starterAccount(page);
  const clientId = await newApp();
  const { verifier, challenge } = await pkce();
  await page.goto(authorizeUrl(clientId, challenge, "read write offline_access"));
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await page.goto(await magicLinkFor(email));
  await expect(page.getByText("Create and edit drafts of forms and changelog posts")).toBeVisible();
  const redirect = caughtRedirect(page);
  await page.getByRole("button", { name: "Allow" }).click();
  const issued = await token(request, {
    grant_type: "authorization_code",
    code: (await redirect).get("code") ?? "",
    redirect_uri: REDIRECT,
    client_id: clientId,
    code_verifier: verifier,
  });
  const { access_token } = (await issued.json()) as { access_token: string };

  // Before any change: Account says so.
  await page.goto(`${app}/dashboard/account`, { waitUntil: "networkidle" });
  const apps = page.getByRole("region", { name: "Connected AI apps" });
  const changes = apps.getByRole("region", { name: `Recent changes by ${clientId}` });
  await expect(changes.getByText(/^None yet\./)).toBeVisible();

  // A project made in the dashboard, then a form draft saved through the MCP Worker.
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(`e2e-${crypto.randomUUID().slice(0, 8)}`);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(/\/dashboard\/projects\/e2e-/);
  const listed = await mcp(request, access_token, "list_projects");
  const project = JSON.parse(listed.body.result.content[0].text).projects[0].id;
  const made = await mcp(request, access_token, "create_form_draft", { project, name: "Beta" });
  expect(made.body.result.isError ?? false).toBe(false);

  await page.goto(`${app}/dashboard/account`, { waitUntil: "networkidle" });
  await expect(changes.getByText("Created a form draft")).toBeVisible();
  await expect(changes.getByText(/· My workspace · just now/)).toBeVisible();
});

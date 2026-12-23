import { oauthProviderAuthServerMetadata, verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { Pool } from "pg";
import { type Auth, createAuth, isMember, MEMBERSHIPS } from "./auth.ts";

// Spike auth Worker: Better Auth as the OAuth authorization server for MCP clients, with
// sign-in, a workspace picker and a consent page. Throwaway (phase 8b, slice 0).
export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    logRequest(request, url);
    // One pool per request, closed once the response is built (Better Auth's responses
    // are not streamed).
    const pool = new Pool({ connectionString: env.SPIKE_MCP_DATABASE_URL, max: 1 });
    const auth = createAuth(pool, {
      authUrl: env.SPIKE_MCP_AUTH_URL,
      mcpUrl: env.SPIKE_MCP_SERVER_URL,
      secret: env.SPIKE_MCP_AUTH_SECRET,
      allowDcr: String(env.SPIKE_MCP_ALLOW_DCR) === "1",
    });
    try {
      return await route(request, url, auth, pool, env.SPIKE_MCP_AUTH_URL);
    } catch (error) {
      console.log(JSON.stringify({ event: "auth.error", message: String(error) }));
      return new Response("Something went wrong", { status: 500 });
    } finally {
      ctx.waitUntil(pool.end());
    }
  },
} satisfies ExportedHandler<Env>;

async function route(
  request: Request,
  url: URL,
  auth: Auth,
  pool: Pool,
  authUrl: string,
): Promise<Response> {
  const path = url.pathname;
  if (path.startsWith("/api/auth/")) return auth.handler(request);
  if (path.startsWith("/.well-known/oauth-authorization-server")) {
    return oauthProviderAuthServerMetadata(auth, {
      headers: { "Access-Control-Allow-Origin": "*" },
    })(request);
  }
  if (path === "/spike-client.json") return Response.json(spikeClient(authUrl));
  if (path === "/spike-redirect-client.json") {
    return Response.redirect(`${authUrl}/spike-client.json`, 302);
  }
  if (request.method === "POST" && request.headers.get("origin") !== authUrl) {
    return new Response("Wrong origin", { status: 403 });
  }
  const signedQuery = url.search.slice(1);
  if (path === "/sign-in") {
    if (request.method === "GET") return page("Sign in", signInForm());
    const form = await request.formData();
    const response = await auth.api.signInEmail({
      body: {
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
        oauth_query: signedQuery,
      } as { email: string; password: string },
      headers: request.headers,
      asResponse: true,
    });
    return followJson(response);
  }
  if (path === "/workspace") return workspacePage(request, auth, pool, signedQuery);
  if (path === "/consent") return consentPage(request, url, auth, signedQuery);
  return new Response("Not found", { status: 404 });
}

async function workspacePage(
  request: Request,
  auth: Auth,
  pool: Pool,
  signedQuery: string,
): Promise<Response> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response("Sign in first", { status: 401 });
  const workspaces = MEMBERSHIPS[session.user.email] ?? [];
  if (request.method === "GET") {
    const options = workspaces
      .map((w) => `<label><input type="radio" name="workspace" value="${esc(w.id)}" required> ${esc(w.name)}</label><br>`)
      .join("");
    return page(
      "Choose a workspace",
      `<form method="post"><p>Which workspace may this AI app reach?</p>${options}<button>Continue</button></form>`,
    );
  }
  const form = await request.formData();
  const workspaceId = form.get("workspace");
  if (!isMember(session.user.email, workspaceId)) {
    return new Response("Not your workspace", { status: 403 });
  }
  await pool.query(`update "session" set "mcpWorkspaceId" = $1 where "id" = $2`, [
    workspaceId,
    session.session.id,
  ]);
  const response = await auth.api.oauth2Continue({
    body: { postLogin: true, oauth_query: signedQuery },
    headers: request.headers,
    asResponse: true,
  });
  return followJson(response);
}

async function consentPage(
  request: Request,
  url: URL,
  auth: Auth,
  signedQuery: string,
): Promise<Response> {
  const { secret } = await auth.$context;
  if (!(await verifyOAuthQueryParams(signedQuery, secret))) {
    return new Response("This request has expired or was changed", { status: 400 });
  }
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return new Response("Sign in first", { status: 401 });
  if (request.method === "POST") {
    const form = await request.formData();
    const response = await auth.api.oauth2Consent({
      body: { accept: form.get("accept") === "yes", oauth_query: signedQuery },
      headers: request.headers,
      asResponse: true,
    });
    return followJson(response);
  }
  const clientId = url.searchParams.get("client_id") ?? "";
  const client = await auth.api.getOAuthClientPublic({
    query: { client_id: clientId },
    headers: request.headers,
  });
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  const workspaceId = session.session.mcpWorkspaceId;
  const workspace = (MEMBERSHIPS[session.user.email] ?? []).find((w) => w.id === workspaceId);
  const scopes = (url.searchParams.get("scope") ?? "").split(" ").filter(Boolean);
  return page(
    "Allow access?",
    `<p class="host">${esc(hostOf(clientId) ?? clientId)}</p>
     <p>says it is <b>${esc(client.client_name ?? "an unnamed app")}</b>
     and will be sent back to <b>${esc(hostOf(redirectUri) ?? redirectUri)}</b>.</p>
     <p>Workspace: <b>${esc(workspace?.name ?? "none")}</b></p>
     <p>Scopes:</p><ul>${scopes.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
     <form method="post">
       <button name="accept" value="yes">Allow</button>
       <button name="accept" value="no">Deny</button>
     </form>`,
  );
}

// Better Auth answers these server calls with JSON `{ redirect: true, url }` and the
// session cookies; turn that into a browser redirect that keeps the cookies.
async function followJson(response: Response): Promise<Response> {
  const body: unknown = await response.clone().json().catch(() => null);
  const next =
    body && typeof body === "object" && "url" in body && typeof body.url === "string"
      ? body.url
      : null;
  if (!response.ok || !next) {
    console.log(JSON.stringify({ event: "auth.step_failed", status: response.status }));
    return new Response(`Step failed (${response.status})`, { status: response.status || 400 });
  }
  const headers = new Headers({ location: next });
  for (const cookie of response.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

function spikeClient(authUrl: string) {
  return {
    client_id: `${authUrl}/spike-client.json`,
    client_name: "Spike smoke client",
    redirect_uris: ["http://127.0.0.1:8976/callback"],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

function signInForm(): string {
  return `<form method="post">
    <label>Email <input name="email" type="email" required autocomplete="username"></label><br>
    <label>Password <input name="password" type="password" required autocomplete="current-password"></label><br>
    <button>Sign in</button></form>`;
}

function page(title: string, body: string): Response {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
     <title>${esc(title)}</title>
     <style>body{font:16px system-ui;max-width:28rem;margin:3rem auto;padding:0 1rem}
     .host{font-size:1.5rem;font-weight:700}button{margin:.5rem .5rem 0 0;padding:.5rem 1rem}</style>
     <h1>${esc(title)}</h1>${body}</html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "x-frame-options": "DENY" } },
  );
}

function hostOf(raw: string): string | null {
  try {
    return new URL(raw).host || null;
  } catch {
    return null;
  }
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Ids and paths only: never tokens, codes, emails or passwords.
function logRequest(request: Request, url: URL): void {
  console.log(
    JSON.stringify({
      event: "auth.request",
      method: request.method,
      path: url.pathname,
      clientId: url.searchParams.get("client_id"),
      resource: url.searchParams.get("resource"),
      scope: url.searchParams.get("scope"),
      prompt: url.searchParams.get("prompt"),
      userAgent: request.headers.get("user-agent"),
    }),
  );
}

// Spike smoke test (phase 8b slice 0). Needs both Workers running behind the tunnels and
// SPIKE_MCP_AUTH_URL / SPIKE_MCP_SERVER_URL set to the tunnel URLs.
// node --env-file=../../secrets/.env smoke.mjs [--slow]
import { createHash, randomBytes } from "node:crypto";

const AUTH = process.env.SPIKE_MCP_AUTH_URL;
const MCP = process.env.SPIKE_MCP_SERVER_URL;
if (!AUTH?.startsWith("https://") || !MCP?.startsWith("https://")) {
  throw new Error("Set SPIKE_MCP_AUTH_URL and SPIKE_MCP_SERVER_URL to the tunnel URLs");
}
const RESOURCE = `${MCP}/mcp`;
const CLIENT_ID = `${AUTH}/spike-client.json`;
const REDIRECT_URI = "http://127.0.0.1:8976/callback";
const PASSWORD = "spike-password-1";

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
  if (!ok) failures++;
}

// A tiny cookie jar per user.
function jar() {
  const cookies = new Map();
  return {
    header: () => [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
    take(response) {
      for (const c of response.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const i = pair.indexOf("=");
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
  };
}

async function go(cookies, url, init = {}) {
  const response = await fetch(url, {
    ...init,
    redirect: "manual",
    // As a browser sends on page loads and form posts; without it Better Auth answers JSON.
    headers: {
      "sec-fetch-mode": "navigate",
      accept: "text/html",
      ...(init.headers ?? {}),
      cookie: cookies.header(),
    },
  });
  cookies.take(response);
  // Node's fetch always sends sec-fetch-mode: cors, so Better Auth answers its redirects
  // as JSON { redirect, url } instead of a 302. Treat both the same.
  if (response.status === 200 && response.headers.get("content-type")?.includes("json")) {
    const body = await response.clone().json().catch(() => null);
    if (body?.redirect === true && typeof body.url === "string") {
      return new Response(null, { status: 302, headers: { location: body.url } });
    }
  }
  return response;
}

const form = (data) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded", origin: AUTH },
  body: new URLSearchParams(data).toString(),
});

function authorizeUrl(clientId, scope, challenge) {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope,
    state: randomBytes(8).toString("hex"),
    code_challenge: challenge,
    code_challenge_method: "S256",
    resource: RESOURCE,
  });
  return `${AUTH}/api/auth/oauth2/authorize?${q}`;
}

const abs = (location) => new URL(location, AUTH).toString();

// Full browser flow for one user and workspace; returns the token response.
async function connect(email, workspace, scope = "read offline_access") {
  const cookies = jar();
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  let r = await go(cookies, authorizeUrl(CLIENT_ID, scope, challenge));
  let next = abs(r.headers.get("location") ?? "");
  check(`${email}: authorize sends to sign-in`, next.includes("/sign-in"), `${r.status}`);
  r = await go(cookies, next, form({ email, password: PASSWORD }));
  next = abs(r.headers.get("location") ?? "");
  check(`${email}: sign-in leads to the workspace picker`, next.includes("/workspace"), `${r.status}`);
  const picker = await go(cookies, next);
  const pickerHtml = await picker.text();
  check(`${email}: picker lists ${workspace}`, pickerHtml.includes(`value="${workspace}"`));
  if (email === "alice@spike.test") {
    const wrong = await go(cookies, next, form({ workspace: "ws_bob" }));
    check("alice cannot pick bob's workspace", wrong.status === 403, `${wrong.status}`);
  }
  r = await go(cookies, next, form({ workspace }));
  next = abs(r.headers.get("location") ?? "");
  if (next.startsWith(REDIRECT_URI)) {
    // Consent stored from an earlier run for this workspace: no consent page.
    console.log(`INFO  ${email}: consent already given for ${workspace}, page skipped`);
  } else {
    check(`${email}: picker leads to consent`, next.includes("/consent"), `${r.status}`);
    const consent = await go(cookies, next);
    const consentHtml = await consent.text();
    check(`${email}: consent shows the client's host`, consentHtml.includes(new URL(AUTH).host));
    r = await go(cookies, next, form({ accept: "yes" }));
    next = abs(r.headers.get("location") ?? "");
  }
  const callback = new URL(next);
  const code = callback.searchParams.get("code");
  check(`${email}: consent returns a code to the client`, Boolean(code) && callback.origin === "http://127.0.0.1:8976");
  const tokenResponse = await fetch(`${AUTH}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: code ?? "",
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID,
      code_verifier: verifier,
      resource: RESOURCE,
    }),
  });
  const tokens = await tokenResponse.json();
  check(`${email}: token exchange`, tokenResponse.ok && typeof tokens.access_token === "string", `${tokenResponse.status}`);
  return { tokens, cookies };
}

let rpcId = 0;
async function rpc(token, method, params = {}, extraUrl = "") {
  return fetch(`${RESOURCE}${extraUrl}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
}

async function rpcJson(response) {
  const text = await response.text();
  const data = text.startsWith("{") ? text : (text.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6);
  try {
    return JSON.parse(data);
  } catch {
    return { raw: text.slice(0, 200) };
  }
}

function claims(token) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
}

// --- Client registration through CIMD --------------------------------------------------
for (const [name, clientId] of [
  ["off-list host", "https://example.com/client.json"],
  ["lookalike host", "https://claude.ai.evil.test/client.json"],
  ["redirecting metadata URL", `${AUTH}/spike-redirect-client.json`],
]) {
  const r = await fetch(authorizeUrl(clientId, "read", "x".repeat(43)), { redirect: "manual" });
  const location = r.headers.get("location") ?? "";
  check(`${name} is refused`, !location.includes("/sign-in") && !location.includes("code="), `${r.status} ${location.slice(0, 80)}`);
}
const sessionJwt = await fetch(`${AUTH}/api/auth/token`);
check("the JWT plugin's /token route is off", sessionJwt.status === 404, `${sessionJwt.status}`);

// --- Connect alice (Alpha) and bob ----------------------------------------------------
const alice = await connect("alice@spike.test", "ws_alpha");
const bob = await connect("bob@spike.test", "ws_bob");
const aliceToken = alice.tokens.access_token;
const c = claims(aliceToken);
console.log("      alice's token claims:", JSON.stringify({ ...c, sub: "(id)" }));
check("token is bound to the MCP resource", c.aud === RESOURCE || (Array.isArray(c.aud) && c.aud.includes(RESOURCE)));
check("token carries the workspace", c.workspace_id === "ws_alpha");

// --- MCP calls -------------------------------------------------------------------------
let r = await rpc(aliceToken, "tools/list");
let body = await rpcJson(r);
check("tools/list works with a valid token", r.status === 200 && Array.isArray(body.result?.tools), `${r.status} ${JSON.stringify(body).slice(0, 120)}`);
r = await rpc(aliceToken, "tools/call", { name: "list_projects", arguments: {} });
body = await rpcJson(r);
const aliceText = body.result?.content?.[0]?.text ?? "";
check("alice sees Alpha's projects only", aliceText.includes("prj_a1") && !aliceText.includes("prj_bob1"), aliceText);
r = await rpc(bob.tokens.access_token, "tools/call", { name: "list_projects", arguments: {} });
body = await rpcJson(r);
const bobText = body.result?.content?.[0]?.text ?? "";
check("bob sees his projects only", bobText.includes("prj_bob1") && !bobText.includes("prj_a1"), bobText);
r = await rpc(aliceToken, "tools/call", { name: "create_form_draft", arguments: { title: "Hi" } });
const challenge = r.headers.get("www-authenticate") ?? "";
check("a read token calling a write tool is asked for more scope", r.status === 403 && challenge.includes("insufficient_scope") && challenge.includes("write"), `${r.status} ${challenge}`);
r = await rpc(null, "tools/list", {}, `?access_token=${encodeURIComponent(aliceToken)}`);
check("a token in the query string is refused", r.status === 401, `${r.status}`);
r = await rpc(alice.tokens.refresh_token ?? "x", "tools/list");
check("a refresh token is refused as an access token", r.status === 401, `${r.status}`);
const tampered = `${aliceToken.slice(0, -4)}AAAA`;
r = await rpc(tampered, "tools/list");
check("a tampered token is refused", r.status === 401, `${r.status}`);

// --- Refresh, then revoke the connection -------------------------------------------------
const refreshed = await fetch(`${AUTH}/api/auth/oauth2/token`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: alice.tokens.refresh_token ?? "",
    client_id: CLIENT_ID,
    resource: RESOURCE,
  }),
});
const refreshedTokens = await refreshed.json();
check("refresh gives a new access token", refreshed.ok && typeof refreshedTokens.access_token === "string", `${refreshed.status}`);
check("the refreshed token keeps the workspace", refreshed.ok && claims(refreshedTokens.access_token).workspace_id === "ws_alpha");

const consents = await go(alice.cookies, `${AUTH}/api/auth/oauth2/get-consents`);
const list = await consents.json();
const consent = Array.isArray(list) ? list.find((x) => x.referenceId === "ws_alpha") : null;
check("alice's consent for Alpha is listed", Boolean(consent), JSON.stringify(list).slice(0, 160));
const del = await go(alice.cookies, `${AUTH}/api/auth/oauth2/delete-consent`, {
  method: "POST",
  headers: { "content-type": "application/json", origin: AUTH },
  body: JSON.stringify({ id: consent?.id }),
});
check("alice revokes the connection", del.ok, `${del.status}`);
r = await rpc(refreshedTokens.access_token, "tools/list");
check("an unexpired token stops working at once after revoking", r.status === 401, `${r.status}`);
const afterRevoke = await fetch(`${AUTH}/api/auth/oauth2/token`, {
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshedTokens.refresh_token ?? "",
    client_id: CLIENT_ID,
    resource: RESOURCE,
  }),
});
console.log(`INFO  refresh after revoking answers ${afterRevoke.status}`);
r = await rpc(bob.tokens.access_token, "tools/list");
check("bob's connection is unaffected", r.status === 200, `${r.status}`);

if (process.argv.includes("--slow")) {
  console.log("      waiting 125 s for bob's token to expire...");
  await new Promise((done) => setTimeout(done, 125_000));
  r = await rpc(bob.tokens.access_token, "tools/list");
  check("an expired token is refused", r.status === 401, `${r.status}`);
}

console.log(failures ? `\n${failures} failed` : "\nall passed");
process.exitCode = failures ? 1 : 0;

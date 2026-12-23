# Spike 04: MCP server and OAuth on Workers (phase 8b, slice 0)

Throwaway. Two local Workers and fake data:

- `auth/` (:5181): Better Auth 1.7.29 as the OAuth authorization server, with `mcp()`,
  `cimd()` and `jwt()` (its `/token` route and header off). Email and password sign-in,
  a workspace picker (`postLogin`), a consent page. The picked workspace becomes the
  consent's reference and the token's `workspace_id` claim.
- `mcp/` (:5182): `@modelcontextprotocol/server` 2.6.0, stateless (`createMcpHandler`),
  behind `createMcpProtectedRequestHandler` (issuer, audience, `typ: at+jwt`, `azp`,
  JWKS over HTTP). Tools `list_projects` (`read`) and `create_form_draft` (`write`,
  `scopeChallenge`). Each call also checks that the consent still exists (revocation).
- `probe/`: the Worker deployed once to workers.dev to fetch ChatGPT's documents, then
  deleted (`cf workers delete`).

## Run

```sh
docker compose up -d                       # spike Postgres on 127.0.0.1:5435
pnpm install
cd auth && node --env-file=../../../secrets/.env scripts/setup-db.ts   # tables, 2 users
pnpm typecheck && pnpm build
cd auth && pnpm dev    # and in another shell: cd mcp && pnpm dev
cloudflared tunnel --url http://localhost:5181   # and :5182; put both https URLs in
                                                 # secrets/.env, restart both Workers
node --env-file=../../secrets/.env smoke.mjs [--slow]
```

Values come from `secrets/.env` (`SPIKE_MCP_*`, names in `secrets/.env.example`). Users:
`alice@spike.test` (workspaces Alpha and Beta), `bob@spike.test` (Bob's Bakery), password
`spike-password-1` (local only).

## Results (2026-12-23)

- **SDK v2 on Workers:** runs in workerd with `nodejs_compat` (needed for `pg` anyway;
  not tried without). MCP Worker bundle 1,095 KB, 265 KB gzipped.
- **Better Auth MCP + CIMD on Workers:** works. Auth Worker 1,450 KB, 346 KB gzipped.
- **Custom fetch:** `cimd({ fetchClientMetadataResource })` is required and takes ours;
  `isMetadataDocumentUrlAllowed` is the allowlist gate. https only, default port, exact
  host, `redirect: "manual"`, 16 KB cap, 5 s timeout (`auth/src/cimd-fetch.ts`).
- **Smoke, all passed** (34 checks, plus expiry with `--slow`): off-list, lookalike and
  redirecting client IDs refused; `/token` off; sign-in, picker, consent, code, token;
  token `aud` is the MCP resource, carries `workspace_id`; Alice sees only Alpha, Bob only
  his; Alice cannot pick Bob's workspace; a read token on the write tool gets 403
  `insufficient_scope` with `scope="write"`; token in the query string, refresh token as
  access token, tampered token, expired token: 401; refresh keeps the workspace;
  revoking (deleting the consent) stops an unexpired token at once; Bob unaffected.
- **Claude (claude.ai, real, through the tunnel):** connected and listed Alpha's projects.
  CIMD, client ID `https://claude.ai/oauth/mcp-oauth-client-metadata`, asked for
  `read offline_access` with `resource`. Authenticated calls all on protocol
  `2026-07-28` (`server/discover`, `tools/list`, `tools/call`, `subscriptions/listen`);
  its first unauthenticated probe was a `2025-11-25` `initialize`, answered 401.
- **ChatGPT (chatgpt.com, real):** CIMD, client ID `https://chatgpt.com/oauth/client.json`
  (`private_key_jwt`, `jwks_uri` on chatgpt.com, redirect
  `https://chatgpt.com/connector_platform_oauth_redirect`). Asked for `read` only. The
  local Worker's fetch of its document got chatgpt.com's 403 challenge page, with or
  without a User-Agent, while Node and curl on the same machine got 200. The deployed
  probe Worker got 200 JSON for the document and its JWKS. So it is a local-runtime
  block; **a real ChatGPT connection is still untested** (preview, slice 1 or 2).
- Both apps warn that a custom connector is untrusted; that stays until a directory
  listing (after launch).

## Findings for slices 1 and 2

1. Deleting a consent does not revoke its refresh tokens: a refresh after it answered
   200. Revoking must also revoke them (the MCP Worker's consent check still refused the
   new access token).
2. ChatGPT asked only for `read` (the scope our 401 announces), so it gets no refresh
   token. Announce `read offline_access`.
3. Better Auth seeds `oauthResource` rows in the background on first use; with a pool per
   request it ran after `pool.end()` ("Cannot use a pool after calling end"), retried
   later. Seed resources once (migration or `resourceSeedMode`) or keep the pool open for
   `waitUntil`.
4. Authorize answers JSON `{ redirect, url }` instead of a 302 unless the request looks
   like a browser navigation (`sec-fetch-mode: navigate`); Node's fetch sends `cors`.
   e2e tests must use a real browser or follow the JSON.
5. Claude opens `subscriptions/listen` (a long SSE stream). Decide in slice 2 whether to
   support it on Workers or refuse it.
6. Workers' local runtime support ended at compatibility date 2026-12-06 here; 2026-12-03
   used, as in the apps.

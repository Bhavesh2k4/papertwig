import { createMcpProtectedRequestHandler } from "@better-auth/mcp";

// The check in front of every MCP call (Phase 8b slices 1 and 2). An access token is a JWT
// the app signs for one audience, the MCP endpoint. It is accepted only from the
// Authorization header, signed by the app's keys, for this issuer and audience, unexpired,
// typed `at+jwt` (a session JWT is not), naming its user and app, and only while the
// connection exists (the person has not disconnected the app). Anything else is a 401
// with an RFC 9728 challenge, so the AI app knows where to sign in again. A token's scopes
// count only as far as the connection still grants them (exit gate): a token from before a
// disconnect and a narrower reconnect gets no more than the reconnect gave.

export type McpTokenOptions = {
  /** The app's Better Auth issuer: `${BETTER_AUTH_URL}/api/auth`. */
  issuer: string;
  /** The MCP endpoint (core mcpResource), the only audience accepted. */
  resource: string;
  /** Scopes every call needs; a token without one gets a 403 naming it. */
  requiredScopes?: readonly string[];
  /** Scopes the 401 challenge asks for. Defaults to `requiredScopes`. */
  challengeScopes?: readonly string[];
};

/** Who is calling: the person and the AI app, from a verified token. */
export type McpCaller = { userId: string; clientId: string; scopes: readonly string[] };

export function protectMcp(
  options: McpTokenOptions,
  /** The scopes the connection grants now (its consent's), or null when there is none. */
  granted: (caller: McpCaller) => Promise<readonly string[] | null>,
  handler: (request: Request, caller: McpCaller) => Promise<Response>,
): (request: Request) => Promise<Response> {
  const challenge = options.challengeScopes ?? options.requiredScopes ?? [];
  const refuse = () => unauthorized(options.resource, challenge);
  const verified = createMcpProtectedRequestHandler(
    {
      issuer: options.issuer,
      audience: options.resource,
      jwksUrl: `${options.issuer}/jwks`,
      jwtVerifyOptions: { typ: "at+jwt", requiredClaims: ["sub", "azp", "exp"] },
      requiredScopes: options.requiredScopes,
      challengeScopes: options.challengeScopes,
    },
    async (request, claims) => {
      const caller = callerOf(claims);
      const now = caller ? await granted(caller) : null;
      if (!caller || !now) return refuse();
      const scopes = caller.scopes.filter((s) => now.includes(s));
      if (!(options.requiredScopes ?? []).every((s) => scopes.includes(s))) return refuse();
      return handler(request, { ...caller, scopes });
    },
  );
  return (request) => {
    // Tokens are never read from the query string (MCP authorization spec).
    if (new URL(request.url).searchParams.has("access_token")) {
      return Promise.resolve(refuse());
    }
    return verified(request);
  };
}

function callerOf(claims: Record<string, unknown>): McpCaller | null {
  const { sub, azp, scope } = claims;
  if (typeof sub !== "string" || sub === "" || typeof azp !== "string" || azp === "") return null;
  const scopes = typeof scope === "string" ? scope.split(" ").filter(Boolean) : [];
  return { userId: sub, clientId: azp, scopes };
}

/** Where an MCP client finds how to sign in (RFC 9728: the path follows the well-known part). */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource);
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname === "/" ? "" : url.pathname}`;
}

// The same challenge Better Auth sends for a missing or bad token, so an AI app reacts to a
// disconnected connection the same way: sign in again, asking for these scopes.
function unauthorized(resource: string, scopes: readonly string[]): Response {
  const scope = scopes.length > 0 ? `, scope="${scopes.join(" ")}"` : "";
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Unauthorized" }, id: null }),
    {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": `Bearer error="invalid_token", resource_metadata="${resourceMetadataUrl(resource)}"${scope}`,
      },
    },
  );
}

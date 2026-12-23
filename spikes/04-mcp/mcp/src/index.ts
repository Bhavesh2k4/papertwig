import { createMcpProtectedRequestHandler } from "@better-auth/mcp";
import {
  type AuthInfo,
  createMcpHandler,
  type McpHttpHandler,
  McpServer,
  requireScopes,
} from "@modelcontextprotocol/server";
import { Pool } from "pg";
import * as z from "zod";

// Spike MCP Worker: a stateless MCP server (SDK v2) that accepts only access tokens the
// spike auth Worker issued for this resource. Fake data. Throwaway (phase 8b, slice 0).

const SCOPES = ["read", "responses", "write", "publish", "offline_access"];

const FAKE_PROJECTS: Record<string, readonly { id: string; name: string }[]> = {
  ws_alpha: [
    { id: "prj_a1", name: "Alpha launch" },
    { id: "prj_a2", name: "Alpha survey" },
  ],
  ws_beta: [{ id: "prj_b1", name: "Beta waitlist" }],
  ws_bob: [{ id: "prj_bob1", name: "Bakery feedback" }],
};

type Ctx = { workspaceId: string; clientId: string };

function buildServer(ctx: Ctx): McpServer {
  const server = new McpServer({ name: "papertwig-spike", version: "0.0.1" });
  server.registerTool(
    "list_projects",
    {
      description: "Lists the projects in the connected Papertwig workspace.",
      annotations: { readOnlyHint: true },
    },
    async () => ({
      content: [
        { type: "text", text: JSON.stringify({ projects: FAKE_PROJECTS[ctx.workspaceId] ?? [] }) },
      ],
    }),
  );
  server.registerTool(
    "create_form_draft",
    {
      description: "Creates a private form draft. Never publishes.",
      inputSchema: z.object({ title: z.string().min(1).max(120) }),
      scopeChallenge: requireScopes("write"),
    },
    async ({ title }) => ({
      content: [{ type: "text", text: JSON.stringify({ draft: { title, status: "draft" } }) }],
    }),
  );
  return server;
}

let handlerCache: { legacy: string; handler: McpHttpHandler } | null = null;

function mcpHandler(legacy: string): McpHttpHandler {
  if (handlerCache?.legacy === legacy) return handlerCache.handler;
  const handler = createMcpHandler(
    ({ authInfo }) => {
      const extra = authInfo?.extra;
      const workspaceId = typeof extra?.workspaceId === "string" ? extra.workspaceId : "";
      return buildServer({ workspaceId, clientId: authInfo?.clientId ?? "" });
    },
    {
      legacy: legacy === "reject" ? "reject" : "stateless",
      onerror: (error) => console.log(JSON.stringify({ event: "mcp.sdk_error", message: error.message })),
    },
  );
  handlerCache = { legacy, handler };
  return handler;
}

// Revocation: an access token is a signed JWT that stays valid until it expires, so each
// call also checks that the connection's consent still exists (one indexed query).
async function consentExists(databaseUrl: string, userId: string, clientId: string, workspaceId: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const { rowCount } = await pool.query(
      `select 1 from "oauthConsent" where "userId" = $1 and "clientId" = $2 and "referenceId" = $3 limit 1`,
      [userId, clientId, workspaceId],
    );
    return (rowCount ?? 0) > 0;
  } finally {
    await pool.end();
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const resource = `${env.SPIKE_MCP_SERVER_URL}/mcp`;
    const issuer = `${env.SPIKE_MCP_AUTH_URL}/api/auth`;
    const metadataUrl = `${env.SPIKE_MCP_SERVER_URL}/.well-known/oauth-protected-resource/mcp`;

    if (url.pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return Response.json(
        {
          resource,
          authorization_servers: [issuer],
          scopes_supported: SCOPES,
          bearer_methods_supported: ["header"],
        },
        { headers: { "access-control-allow-origin": "*" } },
      );
    }
    if (url.pathname !== "/mcp") return new Response("Not found", { status: 404 });
    await logRequest(request);
    // Tokens only ever come in the Authorization header (MCP spec).
    if (url.searchParams.has("access_token")) {
      return Response.json({ error: "invalid_request" }, { status: 401 });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

    const protectedHandler = createMcpProtectedRequestHandler(
      {
        issuer,
        audience: resource,
        jwksUrl: `${issuer}/jwks`,
        // `at+jwt` and `azp` keep session JWTs and ID tokens out (Better Auth MCP docs).
        jwtVerifyOptions: { typ: "at+jwt", requiredClaims: ["azp"] },
        requiredScopes: ["read"],
        challengeScopes: ["read"],
      },
      async (req, claims) => {
        const workspaceId = typeof claims.workspace_id === "string" ? claims.workspace_id : null;
        const clientId = typeof claims.azp === "string" ? claims.azp : null;
        if (!workspaceId || !clientId || !claims.sub) {
          return Response.json({ error: "forbidden" }, { status: 403 });
        }
        if (!(await consentExists(env.SPIKE_MCP_DATABASE_URL, claims.sub, clientId, workspaceId))) {
          console.log(JSON.stringify({ event: "mcp.revoked", clientId, workspaceId }));
          return Response.json({ error: "invalid_token" }, { status: 401 });
        }
        const authInfo: AuthInfo = {
          token: "(verified)",
          clientId,
          scopes: typeof claims.scope === "string" ? claims.scope.split(" ") : [],
          expiresAt: claims.exp,
          resource: new URL(resource),
          resourceMetadataUrl: metadataUrl,
          extra: { workspaceId },
        };
        return mcpHandler(env.SPIKE_MCP_LEGACY).fetch(req, { authInfo });
      },
    );
    const response = await protectedHandler(request);
    console.log(JSON.stringify({ event: "mcp.response", status: response.status }));
    return response;
  },
} satisfies ExportedHandler<Env>;

// Protocol version, JSON-RPC method and tool name only: never tokens or arguments.
async function logRequest(request: Request): Promise<void> {
  let method: unknown = null;
  let tool: unknown = null;
  if (request.method === "POST") {
    const body: unknown = await request.clone().json().catch(() => null);
    if (body && typeof body === "object") {
      method = "method" in body ? body.method : null;
      const params = "params" in body ? body.params : null;
      tool = params && typeof params === "object" && "name" in params ? params.name : null;
    }
  }
  console.log(
    JSON.stringify({
      event: "mcp.request",
      httpMethod: request.method,
      protocolVersion: request.headers.get("mcp-protocol-version"),
      method,
      tool,
      hasAuth: request.headers.has("authorization"),
      userAgent: request.headers.get("user-agent"),
    }),
  );
}

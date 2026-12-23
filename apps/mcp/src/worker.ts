import { type AuthInfo, createMcpHandler } from "@modelcontextprotocol/server";
import { MCP_SCOPES } from "@papertwig/core/mcp";
import type { TickedWorkspace } from "@papertwig/db/mcp";
import type { Db } from "@papertwig/db/outbox";
import { type LogFields, log } from "@papertwig/platform/log";
import type { McpCaller } from "@papertwig/platform/mcp-token";
import { resourceMetadataUrl } from "@papertwig/platform/mcp-token";
import { recorder } from "./audit.ts";
import { charge, type Lookups, type Meters, resolveTarget, retryAfter } from "./calls.ts";
import type { McpConfig } from "./config.ts";
import { MAX_BODY_BYTES, readBody } from "./request.ts";
import { buildServer, type ServerFactory, type ToolContext } from "./server.ts";

// The MCP Worker's request handling (Phase 8b slice 2), with its outside world passed in
// so tests can run it without Cloudflare or a token: the off switch, the protected-resource
// metadata, the token check, then per tool call the workspace and the limits, and only
// then the SDK. Logs carry ids, the method, the tool and the status: never arguments,
// answers, emails or tokens.

/** What one authenticated request may look up, for its caller. */
export type CallerLookups = Lookups & { ticked: () => Promise<TickedWorkspace[]> };

export type Authenticate = (
  request: Request,
  serve: (request: Request, caller: McpCaller) => Promise<Response>,
) => Promise<Response>;

export type WorkerDeps = {
  config: McpConfig;
  /** protectMcp in the Worker: verifies the token and the connection, else a 401. */
  authenticate: Authenticate;
  lookups: (caller: McpCaller) => CallerLookups;
  meters: Meters;
  /** The request's database connection, opened on first use, for the tools. */
  db: () => Promise<Db>;
  outboxKey: () => Promise<CryptoKey>;
  enqueue: (jobIds: readonly string[]) => Promise<void>;
  server?: ServerFactory;
  now?: () => Date;
  requestId: string;
};

export async function handle(request: Request, deps: WorkerDeps): Promise<Response> {
  const url = new URL(request.url);
  const metadataPath = new URL(resourceMetadataUrl(deps.config.resource)).pathname;
  const mcpPath = new URL(deps.config.resource).pathname;
  if (url.pathname !== metadataPath && url.pathname !== mcpPath) {
    return new Response("Not found", { status: 404 });
  }
  if (!deps.config.on) {
    log.warn("mcp.off", { requestId: deps.requestId });
    return rpcError(503, "Papertwig's AI connections are paused. Try again later.", null, {
      "retry-after": "300",
    });
  }
  if (url.pathname === metadataPath) return metadata(request, deps.config);
  if (request.method !== "POST") {
    return rpcError(405, "Method not allowed.", null, { allow: "POST" });
  }
  return deps.authenticate(request, (req, caller) => serve(req, caller, deps));
}

// RFC 9728: where an AI app learns which authorization server issues tokens for us.
function metadata(request: Request, config: McpConfig): Response {
  const cors = { "access-control-allow-origin": "*" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  return Response.json(
    {
      resource: config.resource,
      authorization_servers: [config.issuer],
      scopes_supported: MCP_SCOPES,
      bearer_methods_supported: ["header"],
      resource_name: "Papertwig",
    },
    { headers: { ...cors, "cache-control": "public, max-age=3600" } },
  );
}

async function serve(request: Request, caller: McpCaller, deps: WorkerDeps): Promise<Response> {
  const body = await readBody(request);
  if (!body.ok) return rpcError(body.status, body.message, null);
  const lookups = deps.lookups(caller);
  const fields: LogFields = {
    requestId: deps.requestId,
    userId: caller.userId,
    clientId: caller.clientId,
    tool: body.call?.tool,
    ...body.hello,
  };
  const who = { userId: caller.userId, clientId: caller.clientId };
  const now = deps.now ?? (() => new Date());
  const ctx: ToolContext = {
    target: null,
    ticked: lookups.ticked,
    db: deps.db,
    scopes: caller.scopes,
    caller: who,
    now,
    outboxKey: deps.outboxKey,
    enqueue: deps.enqueue,
    record: recorder({ db: deps.db, caller: who, now, fields }),
  };
  if (body.call) {
    ctx.target = await resolveTarget(body.call, lookups);
    if (ctx.target.kind === "workspace") fields.workspaceId = ctx.target.workspace.id;
    else fields.refused = ctx.target.reason;
    const charged = await charge(caller, ctx.target, deps.meters);
    if (!charged.ok) {
      log.info("mcp.limited", { ...fields, per: charged.per });
      const per = charged.per === "minute" ? "a minute" : "a day (UTC)";
      const seconds = retryAfter(charged.per, ctx.now());
      return rpcError(
        429,
        `Too many calls: ${charged.planName} allows ${charged.limit} ${per}. Try again in ${seconds} seconds.`,
        body.call.id,
        { "retry-after": String(seconds) },
      );
    }
  }
  const sdk = createMcpHandler(() => (deps.server ?? buildServer)(ctx), {
    // 2025-era clients too: ChatGPT's protocol version is still unknown (spike).
    legacy: "stateless",
    // Our tool list never changes, so there is nothing to listen for (spike finding 5).
    maxSubscriptions: 0,
    maxRequestBodySize: MAX_BODY_BYTES,
    onerror: (error) => log.warn("mcp.sdk_error", { ...fields, error: error.name }),
  });
  const authInfo: AuthInfo = {
    // The SDK only passes this on; tools never see the token itself.
    token: "verified",
    clientId: caller.clientId,
    scopes: [...caller.scopes],
    resource: new URL(deps.config.resource),
    resourceMetadataUrl: resourceMetadataUrl(deps.config.resource),
  };
  const sdkRequest = new Request(request.url, {
    method: "POST",
    headers: request.headers,
    body: body.text,
  });
  const answer = await sdk.fetch(sdkRequest, { authInfo });
  // Read to the end here: a 2025-era answer is a stream whose tool runs while it is read,
  // and the database connection closes once this returns.
  const bytes = await answer.arrayBuffer();
  log.info("mcp.request", { ...fields, status: answer.status });
  return new Response(bytes, { status: answer.status, headers: answer.headers });
}

function rpcError(
  status: number,
  message: string,
  id: string | number | null,
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id },
    { status, headers },
  );
}

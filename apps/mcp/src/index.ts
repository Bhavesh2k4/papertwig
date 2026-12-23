import { env, waitUntil } from "cloudflare:workers";
import { importSealKey, type OutboxMessage } from "@papertwig/core";
import {
  connectionScopes,
  connectionWorkspaceIds,
  takeDailyCall,
  tickedWorkspaces,
} from "@papertwig/db/mcp";
import { connectionWorkspace } from "@papertwig/db/workspace";
import { withLazyDb } from "@papertwig/platform/db";
import { log } from "@papertwig/platform/log";
import { protectMcp } from "@papertwig/platform/mcp-token";
import { requestId } from "@papertwig/platform/request-id";
import { type MinutePlan, utcDay } from "./calls.ts";
import { readConfig } from "./config.ts";
import { handle } from "./worker.ts";

// The MCP Worker (Phase 8b slice 2): wires worker.ts to Cloudflare, the database and the
// app's token keys. One database connection per request, opened only once it is needed.

export default {
  async fetch(request): Promise<Response> {
    const id = requestId(request.headers);
    const read = readConfig({
      APP_URL: env.APP_URL,
      MCP_URL: env.MCP_URL,
      MCP_SWITCH: env.MCP_SWITCH,
    });
    if (!read.ok) {
      log.error("mcp.config", { requestId: id, error: read.error });
      return new Response("Server misconfigured", { status: 500 });
    }
    const { config } = read;
    const limits = { starter: env.MCP_LIMIT_STARTER, pro: env.MCP_LIMIT_PRO };
    try {
      return await withLazyDb(env.HYPERDRIVE, waitUntil, (db) =>
        handle(request, {
          config,
          requestId: id,
          db,
          // Read on first use: a missing or bad OUTBOX_KEY fails only the publish tools.
          outboxKey: () => importSealKey(env.OUTBOX_KEY ?? ""),
          enqueue: async (jobIds) => {
            if (jobIds.length === 0) return;
            try {
              await env.QUEUE.sendBatch(
                jobIds.map((jobId) => ({ body: { id: jobId } satisfies OutboxMessage })),
              );
            } catch (error) {
              // The rows are committed: the jobs Worker's sweep sends them later.
              log.warn("outbox.enqueue", {
                requestId: id,
                error: error instanceof Error ? error.name : "unknown",
              });
            }
          },
          authenticate: (req, serve) =>
            protectMcp(
              {
                issuer: config.issuer,
                resource: config.resource,
                // An AI app signs in again asking for these (spike finding 2: without
                // offline_access ChatGPT got no refresh token).
                challengeScopes: ["read", "offline_access"],
              },
              async (caller) => connectionScopes(await db(), caller.userId, caller.clientId),
              serve,
            )(req),
          lookups: (caller) => ({
            workspace: async (workspaceId) =>
              connectionWorkspace(await db(), caller.userId, caller.clientId, workspaceId),
            tickedIds: async () =>
              connectionWorkspaceIds(await db(), caller.userId, caller.clientId),
            ticked: async () => tickedWorkspaces(await db(), caller.userId, caller.clientId),
          }),
          meters: {
            minute: async (plan: MinutePlan, key: string) =>
              (await limits[plan].limit({ key })).success,
            day: async (ownerId, limit) =>
              takeDailyCall(await db(), ownerId, utcDay(new Date()), limit),
          },
        }),
      );
    } catch (error) {
      log.error("mcp.error", {
        requestId: id,
        error: error instanceof Error ? error.name : typeof error,
      });
      return Response.json(
        { jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null },
        { status: 500 },
      );
    }
  },
} satisfies ExportedHandler<Env>;

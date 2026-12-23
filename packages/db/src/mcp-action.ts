import { and, eq, lt } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { mcpAction } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for what AI apps changed (Phase 8b slice 6): the MCP Worker records each
// change a write or publish tool made. The person's list in Account reads them in mcp.ts
// (recentMcpActions), since a connection spans workspaces.

/** How long a record is kept; also the privacy policy's figure. */
export const MCP_ACTION_KEEP_DAYS = 90;

/** Ids, numbers, a status or a tag: never answers, titles or anything a visitor wrote. */
export type McpActionDetail = Record<string, string | number>;

/** Records one change, and deletes the workspace's records older than 90 days. */
export async function recordMcpAction(
  workspaceId: WorkspaceId,
  db: Db,
  input: { userId: string; clientId: string; tool: string; detail: McpActionDetail; now: Date },
): Promise<void> {
  const cutoff = new Date(input.now.getTime() - MCP_ACTION_KEEP_DAYS * 24 * 60 * 60 * 1000);
  await db
    .delete(mcpAction)
    .where(and(eq(mcpAction.workspaceId, workspaceId), lt(mcpAction.createdAt, cutoff)));
  await db.insert(mcpAction).values({
    id: uuidv7(),
    workspaceId,
    userId: input.userId,
    clientId: input.clientId,
    tool: input.tool,
    detail: input.detail,
    createdAt: input.now,
  });
}

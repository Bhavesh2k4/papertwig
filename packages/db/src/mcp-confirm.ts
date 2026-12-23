import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { mcpConfirmation } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the MCP publish tools' confirmation codes (Phase 8b slice 5). The MCP
// Worker makes the code and hashes it; only the hash reaches the database. A code is for one
// person, AI app, workspace, tool and set of arguments, until it expires, and works once.

/** What a code is bound to: all of it must match when the code comes back. */
export type ConfirmationBinding = {
  userId: string;
  clientId: string;
  tool: string;
  argsHash: string;
};

/** Expired codes this long ago are deleted when the workspace gets a new one. */
const KEEP_EXPIRED_MS = 24 * 60 * 60 * 1000;

/** Stores a new code's hash, and deletes the workspace's codes long expired. */
export async function issueConfirmation(
  workspaceId: WorkspaceId,
  db: Db,
  input: ConfirmationBinding & { tokenHash: string; expiresAt: Date; now: Date },
): Promise<void> {
  await db
    .delete(mcpConfirmation)
    .where(
      and(
        eq(mcpConfirmation.workspaceId, workspaceId),
        lt(mcpConfirmation.expiresAt, new Date(input.now.getTime() - KEEP_EXPIRED_MS)),
      ),
    );
  await db.insert(mcpConfirmation).values({
    id: uuidv7(),
    workspaceId,
    userId: input.userId,
    clientId: input.clientId,
    tool: input.tool,
    argsHash: input.argsHash,
    tokenHash: input.tokenHash,
    expiresAt: input.expiresAt,
  });
}

/**
 * Spends the code: true once, when it is this workspace's, matches the binding, has not
 * expired and was not used. One statement, so two calls at once can't both spend it.
 */
export async function useConfirmation(
  workspaceId: WorkspaceId,
  db: Db,
  input: ConfirmationBinding & { tokenHash: string; now: Date },
): Promise<boolean> {
  const rows = await db
    .update(mcpConfirmation)
    .set({ usedAt: input.now })
    .where(
      and(
        eq(mcpConfirmation.workspaceId, workspaceId),
        eq(mcpConfirmation.tokenHash, input.tokenHash),
        eq(mcpConfirmation.userId, input.userId),
        eq(mcpConfirmation.clientId, input.clientId),
        eq(mcpConfirmation.tool, input.tool),
        eq(mcpConfirmation.argsHash, input.argsHash),
        gt(mcpConfirmation.expiresAt, input.now),
        isNull(mcpConfirmation.usedAt),
      ),
    )
    .returning({ id: mcpConfirmation.id });
  return rows.length === 1;
}

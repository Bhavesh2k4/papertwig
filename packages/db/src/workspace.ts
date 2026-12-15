import type { PlanKey } from "@papertwig/core";
import { asc, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { member, organization } from "./schema/auth.ts";
import type { WorkspaceId } from "./tenant.ts";

// Our workspace is Better Auth's `organization`; membership is its `member` table. We write
// both ourselves instead of enabling the organization plugin, which would expose create,
// invite and member endpoints we do not use yet (owner, Phase 2 slice 2). The rows match
// the plugin's, so it can be switched on later without moving data.
//
// These look up by user, not by workspace: they are how a signed-in user's workspace is
// found in the first place. Every tenant query after that takes the workspace id first.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const DEFAULT_WORKSPACE_NAME = "My workspace";

export type Workspace = { id: WorkspaceId; name: string; role: string; plan: PlanKey };

// Every workspace is on Starter until subscriptions exist (Phase 6), so the owner can try
// every feature before deciding what each plan holds (owner, 2026-12-15; it was Free).
// This is where the workspace's subscription will be read.
const PLAN: PlanKey = "starter";

/**
 * The plan of a workspace found without a session: from a public page's host (the pages
 * Worker's upload checks). Same answer as `findWorkspace(...).plan`.
 */
export function workspacePlan(_workspaceId: string): PlanKey {
  return PLAN;
}

// The user's workspace. With one workspace per user (no invites yet) this is the one they
// own; the oldest membership wins once there can be more.
export async function findWorkspace(db: Db | Tx, userId: string): Promise<Workspace | null> {
  const [row] = await db
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .limit(1);
  // The one place a membership row becomes a WorkspaceId (see tenant.ts).
  return row ? { ...row, id: row.id as WorkspaceId, plan: PLAN } : null;
}

// Returns the user's workspace, creating it (with the user as owner) the first time. A
// per-user advisory lock makes two first requests at once create one workspace, not two.
export async function ensureWorkspace(db: Db, userId: string): Promise<Workspace> {
  const found = await findWorkspace(db, userId);
  if (found) return found;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
    const again = await findWorkspace(tx, userId);
    if (again) return again;
    const id = uuidv7();
    const now = new Date();
    // Better Auth needs a unique slug; ours is never shown, so the id serves.
    await tx
      .insert(organization)
      .values({ id, name: DEFAULT_WORKSPACE_NAME, slug: id, createdAt: now });
    await tx
      .insert(member)
      .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: now });
    return { id: id as WorkspaceId, name: DEFAULT_WORKSPACE_NAME, role: "owner", plan: PLAN };
  });
}

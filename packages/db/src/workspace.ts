import type { PlanKey } from "@papertwig/core";
import { planOf } from "@papertwig/core/billing";
import { and, asc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { type EntitlementRow, entitlementColumns, entitlementOf } from "./billing.ts";
import type { Db } from "./outbox.ts";
import { member, organization } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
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

// The account pays, not the workspace (owner, 2026-12-16): a workspace's plan is its owner's,
// decided by core planOf from their subscription row and the time now (a plan given while a
// payment processes, a week's grace after one fails). Rows come from the payment provider's
// webhooks. `owner` is the workspace's owner membership.
const owner = alias(member, "owner");

function planFrom(row: EntitlementRow | undefined): PlanKey {
  return planOf(row ? entitlementOf(row) : null, new Date());
}

/**
 * The plan of a workspace found without a session: from a public page's host, or from a
 * job's outbox row. Same answer as `findWorkspace(...).plan`.
 */
export async function workspacePlan(db: Db | Tx, workspaceId: string): Promise<PlanKey> {
  return (await workspaceBilling(db, workspaceId)).plan;
}

/**
 * The plan and the extra custom domains its owner pays for (Phase 6 slice 6). Extras count
 * only on a plan that sells them (core domainAllowance).
 */
export async function workspaceBilling(
  db: Db | Tx,
  workspaceId: string,
): Promise<{ plan: PlanKey; extraDomains: number }> {
  const [row] = await db
    .select({ ...entitlementColumns, extraDomains: subscription.extraDomains })
    .from(owner)
    .innerJoin(subscription, eq(subscription.userId, owner.userId))
    .where(and(eq(owner.organizationId, workspaceId), eq(owner.role, "owner")))
    .orderBy(asc(owner.createdAt), asc(owner.id))
    .limit(1);
  return { plan: planFrom(row), extraDomains: row?.extraDomains ?? 0 };
}

// The user's workspace. With one workspace per user (no invites yet) this is the one they
// own; the oldest membership wins once there can be more.
export async function findWorkspace(db: Db | Tx, userId: string): Promise<Workspace | null> {
  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      role: member.role,
      ...entitlementColumns,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .leftJoin(owner, and(eq(owner.organizationId, organization.id), eq(owner.role, "owner")))
    .leftJoin(subscription, eq(subscription.userId, owner.userId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id), asc(owner.createdAt), asc(owner.id))
    .limit(1);
  if (!row) return null;
  // The one place a membership row becomes a WorkspaceId (see tenant.ts).
  return { id: row.id as WorkspaceId, name: row.name, role: row.role, plan: planFrom(row) };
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
    // The owner may already pay (a deleted workspace's subscription stays with them).
    const plan = await workspacePlan(tx, id);
    return { id: id as WorkspaceId, name: DEFAULT_WORKSPACE_NAME, role: "owner", plan };
  });
}

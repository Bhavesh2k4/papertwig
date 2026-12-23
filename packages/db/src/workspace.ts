import { can, type Decision, type PlanKey } from "@papertwig/core";
import { planOf } from "@papertwig/core/billing";
import { hasFeature } from "@papertwig/core/plans";
import { and, asc, eq, exists, inArray, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { type EntitlementRow, entitlementColumns, entitlementOf } from "./billing.ts";
import type { Db } from "./outbox.ts";
import { member, organization, session } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { mcpConnectionWorkspace, oauthConsent } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";

// Our workspace is Better Auth's `organization`; membership is its `member` table. We write
// both ourselves instead of enabling the organization plugin, which would expose create,
// invite and member endpoints we do not use yet (owner, Phase 2 slice 2). The rows match
// the plugin's, so it can be switched on later without moving data. The open workspace is
// the plugin's column too: session.active_organization_id, one per login (Phase 6b).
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
 * The plan and the extras its owner pays for: custom domains (Phase 6 slice 6) and seats
 * (Phase 6b slice 4). Extras count only on a plan that sells them (core domainAllowance,
 * seatAllowance).
 */
export async function workspaceBilling(
  db: Db | Tx,
  workspaceId: string,
): Promise<{ plan: PlanKey; extraDomains: number; extraSeats: number }> {
  const [row] = await db
    .select({
      ...entitlementColumns,
      extraDomains: subscription.extraDomains,
      extraSeats: subscription.extraSeats,
    })
    .from(owner)
    .innerJoin(subscription, eq(subscription.userId, owner.userId))
    .where(and(eq(owner.organizationId, workspaceId), eq(owner.role, "owner")))
    .orderBy(asc(owner.createdAt), asc(owner.id))
    .limit(1);
  return {
    plan: planFrom(row),
    extraDomains: row?.extraDomains ?? 0,
    extraSeats: row?.extraSeats ?? 0,
  };
}

// The user's own plan, from their own subscription, whichever workspace is open: a
// workspace they make is theirs, so it counts against this plan.
export async function userPlan(db: Db | Tx, userId: string): Promise<PlanKey> {
  const [row] = await db
    .select(entitlementColumns)
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .limit(1);
  return planFrom(row);
}

/** userPlan for many people at once; one without a subscription is on Free. */
export async function userPlans(
  db: Db | Tx,
  userIds: readonly string[],
): Promise<Map<string, PlanKey>> {
  const plans = new Map<string, PlanKey>(userIds.map((id) => [id, "free"]));
  if (userIds.length === 0) return plans;
  const rows = await db
    .select({ userId: subscription.userId, ...entitlementColumns })
    .from(subscription)
    .where(inArray(subscription.userId, [...userIds]));
  for (const { userId, ...row } of rows) plans.set(userId, planFrom(row));
  return plans;
}

// The workspace this login has open (`sessionId`), if the user still belongs to it; else
// their oldest membership. A deleted or left workspace falls back on its own, so nothing
// has to clear the session's column.
export async function findWorkspace(
  db: Db | Tx,
  userId: string,
  sessionId?: string,
): Promise<Workspace | null> {
  const open: SQL[] = sessionId
    ? [
        sql`${member.organizationId} = (select ${session.activeOrganizationId} from ${session} where ${session.id} = ${sessionId} and ${session.userId} = ${userId}) desc nulls last`,
      ]
    : [];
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
    .orderBy(...open, asc(member.createdAt), asc(member.id), asc(owner.createdAt), asc(owner.id))
    .limit(1);
  if (!row) return null;
  // Where a membership row becomes a WorkspaceId (see tenant.ts).
  return { id: row.id as WorkspaceId, name: row.name, role: row.role, plan: planFrom(row) };
}

// One lock per user around making their workspaces, so two requests at once cannot both
// see room for one more (or both make the first).
async function lockUser(tx: Tx, userId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
}

async function insertWorkspace(tx: Tx, userId: string, name: string): Promise<string> {
  const id = uuidv7();
  const now = new Date();
  // Better Auth needs a unique slug; ours is never shown, so the id serves.
  await tx.insert(organization).values({ id, name, slug: id, createdAt: now });
  await tx
    .insert(member)
    .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: now });
  return id;
}

// Returns the user's open workspace, creating one (with the user as owner) the first time.
export async function ensureWorkspace(
  db: Db,
  userId: string,
  sessionId?: string,
): Promise<Workspace> {
  const found = await findWorkspace(db, userId, sessionId);
  if (found) return found;
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const again = await findWorkspace(tx, userId, sessionId);
    if (again) return again;
    const id = await insertWorkspace(tx, userId, DEFAULT_WORKSPACE_NAME);
    // The owner may already pay (a deleted workspace's subscription stays with them).
    const plan = await workspacePlan(tx, id);
    // The user's only membership, made just now: the workspace they act for.
    return { id: id as WorkspaceId, name: DEFAULT_WORKSPACE_NAME, role: "owner", plan };
  });
}

// Plain ids, not WorkspaceId: a listed workspace is one to open, not one to act for.
export type Membership = { id: string; name: string; role: string };

/** Every workspace the user belongs to, oldest membership first: for the switcher. */
export async function listWorkspaces(db: Db | Tx, userId: string): Promise<Membership[]> {
  return db
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id));
}

const ownedBy = (userId: string) => and(eq(member.userId, userId), eq(member.role, "owner"));

/** Workspaces the user owns, which is what the plan's workspace limit counts. */
export async function ownedWorkspaceCount(db: Db | Tx, userId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(member)
    .where(ownedBy(userId));
  return row?.n ?? 0;
}

/**
 * A new workspace owned by the user, if their own plan has room (Phase 6b slice 2). After a
 * downgrade the extra workspaces stay; only making another is refused.
 */
export async function createWorkspace(
  db: Db,
  userId: string,
  name: string,
): Promise<{ ok: true; id: string } | Extract<Decision, { ok: false }>> {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId);
    const decision = can(
      await userPlan(tx, userId),
      "workspace.create",
      await ownedWorkspaceCount(tx, userId),
    );
    if (!decision.ok) return decision;
    return { ok: true as const, id: await insertWorkspace(tx, userId, name) };
  });
}

/**
 * Opens a workspace in one login. False, and nothing changes, unless the session is the
 * user's and they belong to the workspace.
 */
export async function setOpenWorkspace(
  db: Db,
  userId: string,
  sessionId: string,
  workspaceId: string,
): Promise<boolean> {
  const rows = await db
    .update(session)
    .set({ activeOrganizationId: workspaceId })
    .where(
      and(
        eq(session.id, sessionId),
        eq(session.userId, userId),
        exists(
          db
            .select({ one: sql`1` })
            .from(member)
            .where(and(eq(member.userId, userId), eq(member.organizationId, workspaceId))),
        ),
      ),
    )
    .returning({ id: session.id });
  return rows.length > 0;
}

/** A workspace an AI app may act in, and whose account its calls count against. */
export type ConnectionWorkspace = Workspace & { ownerId: string };

/**
 * The workspace an AI app may act in for this person right now (Phase 8b; DECISIONS
 * 2026-12-23): the app is still connected (its consent is there), the person ticked this
 * workspace for it, is still a member, and the owner's plan includes MCP. Where a tool's
 * workspace argument becomes a WorkspaceId; null otherwise. `ownerId` is the account the
 * call limits count against (plans.ts mcpCallsPerMinute, mcpCallsPerDay).
 */
export async function connectionWorkspace(
  db: Db | Tx,
  userId: string,
  clientId: string,
  workspaceId: string,
): Promise<ConnectionWorkspace | null> {
  const tick = mcpConnectionWorkspace;
  const [row] = await db
    .select({
      id: organization.id,
      name: organization.name,
      role: member.role,
      ownerId: owner.userId,
    })
    .from(tick)
    .innerJoin(organization, eq(organization.id, tick.workspaceId))
    .innerJoin(
      member,
      and(eq(member.organizationId, tick.workspaceId), eq(member.userId, tick.userId)),
    )
    .innerJoin(
      oauthConsent,
      and(eq(oauthConsent.userId, tick.userId), eq(oauthConsent.clientId, tick.clientId)),
    )
    .innerJoin(owner, and(eq(owner.organizationId, tick.workspaceId), eq(owner.role, "owner")))
    .where(
      and(eq(tick.workspaceId, workspaceId), eq(tick.userId, userId), eq(tick.clientId, clientId)),
    )
    .orderBy(asc(owner.createdAt), asc(owner.id))
    .limit(1);
  if (!row) return null;
  const plan = await workspacePlan(db, row.id);
  if (!hasFeature(plan, "mcp")) return null;
  // Where a ticked membership becomes a WorkspaceId (see tenant.ts).
  return { id: row.id as WorkspaceId, name: row.name, role: row.role, plan, ownerId: row.ownerId };
}

import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { and, asc, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { member, organization } from "./schema/auth.ts";
import {
  mcpAction,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  mcpConnectionWorkspace as tick,
} from "./schema/oauth.ts";
import { mcpCallDaily } from "./schema/usage.ts";
import { listWorkspaces, workspacePlan } from "./workspace.ts";

// AI app connections (Phase 8b; DECISIONS 2026-12-23, the checkbox design). A connection is
// one person's consent to one AI app (Better Auth's oauth_consent row). The workspaces it
// reaches are the ones the person ticked, kept here and read on every call, so a change
// applies on the next one. These look up by user, like listWorkspaces: a connection is the
// person's, not a workspace's. The per-call check that turns a tool's workspace into a
// WorkspaceId is workspace.ts connectionWorkspace.

/** A workspace the person can tick: theirs or one they are a member of. */
export type WorkspaceChoice = {
  id: string;
  name: string;
  role: string;
  plan: PlanKey;
  /** The owner's plan includes MCP (Starter and Pro). */
  allowed: boolean;
};

export async function workspaceChoices(db: Db | Tx, userId: string): Promise<WorkspaceChoice[]> {
  const memberships = await listWorkspaces(db, userId);
  // One query at a time: a connection runs one, and pg 9 refuses a second meanwhile.
  const choices: WorkspaceChoice[] = [];
  for (const m of memberships) {
    const plan = await workspacePlan(db, m.id);
    choices.push({ ...m, plan, allowed: hasFeature(plan, "mcp") });
  }
  return choices;
}

export type SetWorkspacesResult = { ok: true } | { ok: false; error: "none" | "not_allowed" };

/**
 * Replaces the workspaces an AI app reaches for this person. Every one must be a workspace
 * they belong to whose owner's plan includes MCP; at least one (disconnecting is how to
 * reach none). Nothing changes when any is refused.
 */
export async function setConnectionWorkspaces(
  db: Db,
  userId: string,
  clientId: string,
  workspaceIds: readonly string[],
): Promise<SetWorkspacesResult> {
  const wanted = [...new Set(workspaceIds)];
  if (wanted.length === 0) return { ok: false, error: "none" };
  return db.transaction(async (tx) => {
    const allowed = new Set(
      (await workspaceChoices(tx, userId)).filter((c) => c.allowed).map((c) => c.id),
    );
    if (!wanted.every((id) => allowed.has(id))) return { ok: false, error: "not_allowed" };
    await tx
      .delete(tick)
      .where(
        and(
          eq(tick.userId, userId),
          eq(tick.clientId, clientId),
          notInArray(tick.workspaceId, wanted),
        ),
      );
    await tx
      .insert(tick)
      .values(wanted.map((workspaceId) => ({ workspaceId, userId, clientId })))
      .onConflictDoNothing();
    return { ok: true };
  });
}

/** The workspace ids an AI app reaches for this person (ticked, whatever their plan now). */
export async function connectionWorkspaceIds(
  db: Db | Tx,
  userId: string,
  clientId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: tick.workspaceId })
    .from(tick)
    .where(and(eq(tick.userId, userId), eq(tick.clientId, clientId)));
  return rows.map((r) => r.id);
}

export type Connection = {
  clientId: string;
  /** The name the app gives in its metadata document; shown next to its host. */
  name: string | null;
  scopes: string[];
  connectedAt: Date;
  workspaces: { id: string; name: string }[];
};

/** The person's connected AI apps, newest first, with the workspaces each reaches. */
export async function listConnections(db: Db | Tx, userId: string): Promise<Connection[]> {
  const consents = await db
    .select({
      clientId: oauthConsent.clientId,
      name: oauthClient.name,
      scopes: oauthConsent.scopes,
      connectedAt: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(asc(oauthConsent.createdAt));
  if (consents.length === 0) return [];
  const ticks = await db
    .select({ clientId: tick.clientId, id: organization.id, name: organization.name })
    .from(tick)
    .innerJoin(organization, eq(organization.id, tick.workspaceId))
    .where(
      and(
        eq(tick.userId, userId),
        inArray(
          tick.clientId,
          consents.map((c) => c.clientId),
        ),
      ),
    )
    .orderBy(asc(organization.name));
  return consents.reverse().map((c) => ({
    ...c,
    workspaces: ticks
      .filter((t) => t.clientId === c.clientId)
      .map(({ id, name }) => ({ id, name })),
  }));
}

/** One change an AI app made, for the person's list in Account. */
export type McpActionRow = {
  tool: string;
  detail: Record<string, string | number>;
  workspace: string;
  at: Date;
};

/**
 * The last changes this AI app made for this person, newest first (Phase 8b slice 6), in
 * the workspaces they are still a member of: one they left drops out of the list.
 */
export async function recentMcpActions(
  db: Db | Tx,
  userId: string,
  clientId: string,
  limit = 10,
): Promise<McpActionRow[]> {
  return db
    .select({
      tool: mcpAction.tool,
      detail: mcpAction.detail,
      workspace: organization.name,
      at: mcpAction.createdAt,
    })
    .from(mcpAction)
    .innerJoin(
      member,
      and(eq(member.organizationId, mcpAction.workspaceId), eq(member.userId, userId)),
    )
    .innerJoin(organization, eq(organization.id, mcpAction.workspaceId))
    .where(and(eq(mcpAction.userId, userId), eq(mcpAction.clientId, clientId)))
    .orderBy(desc(mcpAction.createdAt), desc(mcpAction.id))
    .limit(limit);
}

/**
 * The scopes this person's connection to the AI app grants now (their consent's), or null
 * when it isn't connected. The MCP Worker counts a token's scopes only as far as these.
 */
export async function connectionScopes(
  db: Db | Tx,
  userId: string,
  clientId: string,
): Promise<string[] | null> {
  const [row] = await db
    .select({ scopes: oauthConsent.scopes })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .limit(1);
  return row ? row.scopes : null;
}

/** Whether the person still has this AI app connected (their consent is there). */
export async function isConnected(db: Db | Tx, userId: string, clientId: string) {
  const rows = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .limit(1);
  return rows.length > 0;
}

/**
 * Disconnects an AI app for this person, in one transaction: their consent, their refresh
 * and stored access tokens for it, and their ticks. The app's next refresh fails and its
 * next call is refused (its access token is a JWT that lives at most its few minutes, and
 * the MCP server checks the consent on every call). False when nothing was connected.
 */
export async function disconnect(db: Db, userId: string, clientId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(oauthConsent)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
      .returning({ id: oauthConsent.id });
    await tx
      .delete(oauthAccessToken)
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)));
    await tx
      .delete(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)));
    await tx.delete(tick).where(and(eq(tick.userId, userId), eq(tick.clientId, clientId)));
    return gone.length > 0;
  });
}

/** A ticked workspace as list_workspaces shows it: usable unless its owner is on Free. */
export type TickedWorkspace = { id: string; name: string; role: string; usable: boolean };

/**
 * The workspaces an AI app reaches for this person, by name, for the list_workspaces tool:
 * ticked, and still theirs or one they are a member of. Whether a call may act in one is
 * still decided per call by workspace.ts connectionWorkspace.
 */
export async function tickedWorkspaces(
  db: Db | Tx,
  userId: string,
  clientId: string,
): Promise<TickedWorkspace[]> {
  const rows = await db
    .select({ id: organization.id, name: organization.name, role: member.role })
    .from(tick)
    .innerJoin(organization, eq(organization.id, tick.workspaceId))
    .innerJoin(
      member,
      and(eq(member.organizationId, tick.workspaceId), eq(member.userId, tick.userId)),
    )
    .where(and(eq(tick.userId, userId), eq(tick.clientId, clientId)))
    .orderBy(asc(organization.name), asc(organization.id));
  const ticked: TickedWorkspace[] = [];
  for (const r of rows) {
    ticked.push({ ...r, usable: hasFeature(await workspacePlan(db, r.id), "mcp") });
  }
  return ticked;
}

/**
 * Counts one MCP tool call against an account's day (UTC, `YYYY-MM-DD`), unless the day
 * already has `limit` calls: then nothing changes and the answer is false. One statement,
 * so calls made at the same moment can't both take the last one.
 */
export async function takeDailyCall(
  db: Db | Tx,
  ownerId: string,
  day: string,
  limit: number,
): Promise<boolean> {
  if (limit <= 0) return false;
  const rows = await db
    .insert(mcpCallDaily)
    .values({ userId: ownerId, day, count: 1 })
    .onConflictDoUpdate({
      target: [mcpCallDaily.userId, mcpCallDaily.day],
      set: { count: sql`${mcpCallDaily.count} + 1` },
      setWhere: sql`${mcpCallDaily.count} < ${limit}`,
    })
    .returning({ count: mcpCallDaily.count });
  return rows.length > 0;
}

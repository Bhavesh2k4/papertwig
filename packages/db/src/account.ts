import type { AnyColumn, SQL } from "drizzle-orm";
import { and, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { accountUsage } from "./schema/usage.ts";

// The account a workspace belongs to (Phase 6b slice 1; owner, 2026-12-17): its owner, who
// pays, and every workspace they own. Plan limits count the whole account: Free's 2 projects
// are 2 across all of a person's workspaces, and a member's work counts against the owner
// of the workspace it is in. Callers give a workspace they already resolved (session, host,
// outbox row); these widen it only to the workspaces of the same owner, to count, never to
// read or change their content. A workspace without an owner row counts alone.

type Workspace = AnyColumn | SQL | string;

const ref = (ws: Workspace) => (typeof ws === "string" ? sql`${ws}::text` : sql`${ws}`);

/** The workspace's owner (the oldest owner membership), as SQL; null without one. */
export const ownerOf = (ws: Workspace): SQL =>
  sql`(select owner.user_id from member as owner where owner.organization_id = ${ref(ws)} and owner.role = 'owner' order by owner.created_at, owner.id limit 1)`;

/**
 * The account's first workspace (the owner's oldest owned one; the workspace itself without
 * an owner), as SQL: one stable id per account, the same as before for a one-workspace one.
 */
export const firstWorkspaceOf = (ws: Workspace): SQL =>
  sql`coalesce((select first.organization_id from member as first where first.role = 'owner' and first.user_id = ${ownerOf(ws)} order by first.created_at, first.id limit 1), ${ref(ws)})`;

/** True when `column` is a workspace of the same account as `ws` (itself included). */
export const inAccountOf = (column: AnyColumn | SQL, ws: Workspace): SQL =>
  sql`${column} in (select ${ref(ws)} union select owned.organization_id from member as owned where owned.role = 'owner' and owned.user_id = ${ownerOf(ws)})`;

/**
 * Takes turns with every other count-then-add of `what` in the same account, until the
 * transaction ends: two workspaces of one owner can't both take the last place.
 */
export async function lockAccount(tx: Tx, workspaceId: string, what: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`${what}:`} || coalesce(${ownerOf(workspaceId)}, ${workspaceId}::text), 0))`,
  );
}

type AccountMetric = "responses" | "emails";

/**
 * Adds `amount` to the account's month and returns its new total; null for a workspace
 * without an owner (then the workspace's own count is the account's). One statement, so
 * concurrent adds never lose a count.
 */
export async function addAccountUsage(
  tx: Db | Tx,
  workspaceId: string,
  metric: AccountMetric,
  period: string,
  amount: number,
): Promise<number | null> {
  const rows = await tx.execute<{ count: number }>(sql`
    insert into account_usage (user_id, metric, period, count, updated_at)
    select ${ownerOf(workspaceId)}, ${metric}, ${period}, ${amount}, now()
    where ${ownerOf(workspaceId)} is not null
    on conflict (user_id, metric, period)
    do update set count = account_usage.count + excluded.count, updated_at = now()
    returning count`);
  const row = rows.rows[0];
  return row ? Number(row.count) : null;
}

/**
 * Takes one from the account's month if it is under `limit`: "taken", "full", or "alone"
 * for a workspace without an owner. One statement, so two at once can't both take the last.
 */
export async function takeAccountUsage(
  tx: Db | Tx,
  workspaceId: string,
  metric: AccountMetric,
  period: string,
  limit: number,
): Promise<"taken" | "full" | "alone"> {
  const rows = await tx.execute<{ owner: string | null; count: number | null }>(sql`
    with owner as (select ${ownerOf(workspaceId)} as user_id),
    taken as (
      insert into account_usage (user_id, metric, period, count, updated_at)
      select user_id, ${metric}, ${period}, 1, now() from owner
      where user_id is not null and ${limit} >= 1
      on conflict (user_id, metric, period)
      do update set count = account_usage.count + 1, updated_at = now()
      where account_usage.count < ${limit}
      returning count
    )
    select (select user_id from owner) as owner, (select count from taken) as count`);
  const row = rows.rows[0];
  if (!row?.owner) return "alone";
  return row.count === null ? "full" : "taken";
}

/** The account's month so far (0 for a month with no row or a workspace without owner). */
export async function accountUsed(
  db: Db | Tx,
  workspaceId: string,
  metric: AccountMetric,
  period: string,
): Promise<number> {
  const [row] = await db
    .select({ count: accountUsage.count })
    .from(accountUsage)
    .where(
      and(
        sql`${accountUsage.userId} = ${ownerOf(workspaceId)}`,
        eq(accountUsage.metric, metric),
        eq(accountUsage.period, period),
      ),
    );
  return row?.count ?? 0;
}

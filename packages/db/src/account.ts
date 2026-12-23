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

/** The workspaces the person owns (their account), as SQL to use after `in`. */
export const workspacesOf = (userId: SQL | string): SQL =>
  sql`(select owned.organization_id from member as owned where owned.role = 'owner' and owned.user_id = ${ref(userId)})`;

/**
 * Of the account's responses in `period`, those it gave back: hidden in an earlier month
 * and shown in this one (release.ts), as SQL. They are added to the account's month only,
 * not to a workspace's own (usage_counter), so they are what the first has above the
 * second. A workspace deleted this month looks like more, so less comes back until the next.
 */
export const returnedIn = (userId: SQL, period: string): SQL =>
  sql`greatest(0, coalesce((select total.count from account_usage as total where total.user_id = ${userId} and total.metric = 'responses' and total.period = ${period}), 0) - coalesce((select sum(own.count) from usage_counter as own where own.metric = 'responses' and own.period = ${period} and own.workspace_id in ${workspacesOf(userId)}), 0))::int`;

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

/**
 * Seats the account uses (Phase 6b slice 3b): every address that is a member of one of the
 * owner's workspaces or holds a live invite to one, each counted once. `email` (lower-cased)
 * asks instead whether that address already holds a seat. Hold lockAccount(…, "invite").
 */
export async function seatsTaken(
  tx: Tx,
  workspaceId: string,
  now: Date,
  email?: string,
): Promise<number> {
  const seats = sql`(
    select lower(u.email) as email from member as m join "user" as u on u.id = m.user_id
    where m.role = 'member' and ${inAccountOf(sql`m.organization_id`, workspaceId)}
    union
    select i.email from invitation as i
    where i.status = 'pending' and i.expires_at > ${now}
      and ${inAccountOf(sql`i.organization_id`, workspaceId)}
  )`;
  const where = email === undefined ? sql`` : sql`where seats.email = ${email}`;
  const result = await tx.execute<{ n: number }>(
    sql`select count(*)::int as n from ${seats} as seats ${where}`,
  );
  return result.rows[0]?.n ?? 0;
}

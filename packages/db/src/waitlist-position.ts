import type { WaitlistPositionsPayload } from "@papertwig/core";
import { orderOf, POSITIONS_EVERY_MS, rankEntries } from "@papertwig/core/waitlist-position";
import { and, eq, sql } from "drizzle-orm";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";

// Waitlist positions (Phase 4 slice 4; ARCHITECTURE.md, Waitlist position), for the jobs
// Worker. Not a tenant repository: a nudge or check run finds changed waitlists across all
// workspaces, and each job's workspace comes from its outbox row, never from the payload.
// Every statement on a waitlist is scoped by that workspace.

/**
 * Writes one sealed `waitlist.positions` outbox row for each waitlist whose positions
 * changed since its last job, unless that job was queued less than POSITIONS_EVERY_MS ago
 * (then it waits for a later minute). Longest-waiting first, `limit` at most. Waitlists
 * locked by a join or confirm in progress are skipped this time. Returns the rows' ids,
 * and whether any waitlist still has a change waiting (so the caller looks again later).
 */
export async function queueDuePositions(
  db: Db,
  key: CryptoKey,
  limit: number,
): Promise<{ ids: string[]; waiting: boolean }> {
  return db.transaction(async (tx) => {
    const due = await tx.execute<{ workspace_id: string; form_id: string }>(sql`
      update ${waitlist} as w
      set positions_queued_version = w.positions_version, positions_queued_at = now(),
        updated_at = now()
      from (
        select form_id from ${waitlist}
        where positions_version <> positions_queued_version
          and (positions_queued_at is null
            or positions_queued_at <= now() - make_interval(secs => ${POSITIONS_EVERY_MS / 1000}))
        order by positions_queued_at nulls first, form_id
        limit ${limit}
        for update skip locked
      ) as d
      where w.form_id = d.form_id
      returning w.workspace_id, w.form_id`);
    const ids: string[] = [];
    for (const row of due.rows) {
      const payload: WaitlistPositionsPayload = { formId: row.form_id };
      const { id } = await insertResolvedOutbox(
        row.workspace_id,
        tx,
        key,
        "waitlist.positions",
        payload,
      );
      ids.push(id);
    }
    const left = await tx.execute<{ waiting: boolean }>(sql`
      select exists (
        select 1 from ${waitlist} where positions_version <> positions_queued_version
      ) as waiting`);
    return { ids, waiting: left.rows[0]?.waiting === true };
  });
}

/**
 * Ranks the waitlist's confirmed entries with core rankEntries and writes only positions
 * that differ, in one statement joined on the primary key; returns how many it wrote. The
 * ranking is not done in SQL: on a waitlist that grew faster than the planner's
 * statistics, the window query ran 10,000 entries as nested loops (30 s); this way each
 * step is one index scan or key lookups, whatever the statistics say.
 *
 * Two runs for one waitlist take turns (an advisory lock); the waitlist row is not locked,
 * so joins and confirms carry on. A confirm or delete that commits during a run has added
 * to `positions_version`, so a later job picks it up.
 */
export async function recalculatePositions(
  tx: Tx,
  workspaceId: string,
  formId: string,
): Promise<number> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`waitlist.positions:${formId}`}, 0))`,
  );
  const [state] = await tx
    .select({ boost: waitlist.referralBoost })
    .from(waitlist)
    .where(and(eq(waitlist.workspaceId, workspaceId), eq(waitlist.formId, formId)));
  if (!state) return 0;
  const e = waitlistEntry;
  const rows = await tx
    .select({
      id: e.id,
      joinSeq: e.joinSeq,
      verifiedAt: e.verifiedAt,
      referredBy: e.referredBy,
      referralCountedAt: e.referralCountedAt,
      position: e.position,
    })
    .from(e)
    .where(and(eq(e.workspaceId, workspaceId), eq(e.formId, formId)));
  const ranked = rankEntries(
    rows.map((r) => ({
      id: r.id,
      joinSeq: r.joinSeq,
      confirmed: r.verifiedAt !== null,
      referredBy: r.referredBy,
      counted: r.referralCountedAt !== null,
    })),
    orderOf(state.boost),
  );
  const changed = rows.flatMap((r) => {
    const pos = ranked.get(r.id) ?? null;
    return pos === r.position ? [] : [{ id: r.id, pos }];
  });
  if (changed.length === 0) return 0;
  const result = await tx.execute(sql`
    update ${e} set position = u.pos
    from jsonb_to_recordset(${JSON.stringify(changed)}::jsonb) as u(id uuid, pos integer)
    where ${e.workspaceId} = ${workspaceId} and ${e.formId} = ${formId} and ${e.id} = u.id`);
  return result.rowCount ?? 0;
}

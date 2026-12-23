import { currentPeriod, lockedPast, PLANS } from "@papertwig/core/plans";
import { type LockedMonth, nextRelease, type ReleaseStep } from "@papertwig/core/release";
import { periodDays } from "@papertwig/core/usage-notice";
import { canonicalEmail, newRefCode } from "@papertwig/core/waitlist-referral";
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { ownerOf, workspacesOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { accountUsage } from "./schema/usage.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { fanOutResponses } from "./webhook-delivery.ts";
import { userPlan, userPlans } from "./workspace.ts";

// Unlocks the responses a plan's monthly limit hid (submission `over_quota`), once an upgrade
// has room for them (Phase 9 slice 5; ARCHITECTURE.md, "What a limit held back"), for the jobs
// Worker. How many: core release.ts nextRelease.
//
// Not a tenant repository: the limit is the account's, so this goes by owner, over all their
// workspaces. The owners come from the stored responses, never from input, and every
// statement here is scoped to one owner's workspaces.

/** Responses shown in one transaction; an account with more takes several. */
const STEP_ROWS = 100;

/** Every account's locked responses by month, with that month's count; or one account's. */
async function readLocked(db: Db | Tx, userId?: string): Promise<Map<string, LockedMonth[]>> {
  const only =
    userId === undefined ? sql`` : sql`and ${submission.workspaceId} in ${workspacesOf(userId)}`;
  const result = await db.execute<LockedMonth & { user_id: string }>(sql`
    with held as (
      select workspace_id, to_char(created_at at time zone 'UTC', 'YYYY-MM') as period,
        count(*) as locked
      from ${submission} where status = 'over_quota' ${only}
      group by 1, 2
    ), account as (
      select ${ownerOf(sql`held.workspace_id`)} as user_id, period, sum(locked)::int as locked
      from held group by 1, 2
    )
    select account.user_id, account.period, account.locked, coalesce(came.count, 0) as used
    from account
    left join ${accountUsage} as came on came.user_id = account.user_id
      and came.metric = 'responses' and came.period = account.period
    where account.user_id is not null`);
  const accounts = new Map<string, LockedMonth[]>();
  for (const { user_id, ...month } of result.rows) {
    accounts.set(user_id, [...(accounts.get(user_id) ?? []), month]);
  }
  return accounts;
}

/** The accounts, as their owners' ids, with hidden responses there is now room for. */
export async function accountsToRelease(db: Db): Promise<string[]> {
  const accounts = await readLocked(db);
  const plans = await userPlans(db, [...accounts.keys()]);
  return [...accounts].flatMap(([userId, months]) =>
    nextRelease(lockedPast(plans.get(userId) ?? "free"), months) ? [userId] : [],
  );
}

/** `signups`: people added to a waitlist; `deliveries`: webhook deliveries to send. */
export type Released = { shown: number; signups: number; deliveries: number };

/**
 * Shows the account's oldest hidden responses there is room for, STEP_ROWS at most: they
 * become `accepted`, go to its webhooks and into the owners' next daily summary, and a
 * waitlist's join the list, waiting for their confirmation email (held-email.ts). Null when
 * nothing fits, so running it again shows only what still does.
 *
 * Everything is read again under the lock on the account's month, which every arriving
 * response takes too: two runs at once, or a run and a new response, take turns. The locks
 * go in the order a submit takes them (public-submission.ts): the form, then the month.
 */
export async function releaseResponses(
  db: Db,
  userId: string,
  now: Date,
): Promise<Released | null> {
  const period = currentPeriod(now);
  return db.transaction(async (tx) => {
    const forms = await tx
      .select({ id: form.id, kind: form.kind })
      .from(form)
      .where(
        inArray(
          form.id,
          tx.select({ id: submission.formId }).from(submission).where(hiddenOf(userId)),
        ),
      )
      .orderBy(asc(form.id))
      .for("key share");
    await tx
      .insert(accountUsage)
      .values({ userId, metric: "responses", period })
      .onConflictDoUpdate({
        target: [accountUsage.userId, accountUsage.metric, accountUsage.period],
        set: { updatedAt: now },
      });
    const months = (await readLocked(tx, userId)).get(userId);
    const plan = await userPlan(tx, userId);
    const step = months && nextRelease(lockedPast(plan), months);
    if (!step) return null;
    const formIds = forms.map((f) => f.id);
    const rows = await showOldest(tx, userId, formIds, step);
    if (rows.length === 0) return null;

    const released: Released = { shown: rows.length, signups: 0, deliveries: 0 };
    for (const { id, kind } of forms) {
      const joins = rows.filter((r) => kind === "waitlist" && r.formId === id);
      if (joins.length > 0) released.signups += await addSignups(tx, id, joins, now);
    }
    for (const ws of new Set(rows.map((r) => r.workspaceId))) {
      const responses = rows.flatMap((r) =>
        r.workspaceId === ws ? [{ submissionId: r.id, createdAt: r.createdAt }] : [],
      );
      released.deliveries += await fanOutResponses(tx, ws, responses, PLANS[plan].limits.webhooks);
    }
    return released;
  });
}

const hiddenOf = (userId: string) =>
  and(
    eq(submission.status, "over_quota"),
    sql`${submission.workspaceId} in ${workspacesOf(userId)}`,
  );

type Shown = {
  id: string;
  workspaceId: string;
  formId: string;
  createdAt: Date;
  email: string | null;
  joinRef: string | null;
};

/**
 * The step's oldest responses on `formIds` (the locked forms), now accepted. Their own month
 * counted them as they came, so nothing is counted here.
 */
async function showOldest(
  tx: Tx,
  userId: string,
  formIds: string[],
  step: ReleaseStep,
): Promise<Shown[]> {
  const days = periodDays(step.period);
  const from = new Date(`${days.from}T00:00:00Z`);
  const until = new Date(`${days.until}T00:00:00Z`);
  const rows = await tx
    .select({
      id: submission.id,
      workspaceId: submission.workspaceId,
      formId: submission.formId,
      createdAt: submission.createdAt,
      email: submission.email,
      joinRef: submission.joinRef,
    })
    .from(submission)
    .where(
      and(
        hiddenOf(userId),
        inArray(submission.formId, formIds),
        gte(submission.createdAt, from),
        lt(submission.createdAt, until),
      ),
    )
    .orderBy(asc(submission.createdAt), asc(submission.id))
    .limit(Math.min(step.count, STEP_ROWS))
    .for("update");
  if (rows.length === 0) return rows;
  const ids = rows.map((r) => r.id);
  await tx
    .update(submission)
    .set({ status: "accepted", alertedAt: null, joinRef: null })
    .where(and(hiddenOf(userId), inArray(submission.id, ids)));
  return rows;
}

/**
 * Puts the released signups of one waitlist on the list, oldest first, as a join does
 * (public-waitlist.ts addEntry) but with no link yet: `verify_held_at` asks held-email.ts to
 * send one. An address already on the list, or twice among these, is there once; its other
 * responses only show. A friend's code counts if it is still on this list. How many joined.
 */
async function addSignups(tx: Tx, formId: string, joins: Shown[], now: Date): Promise<number> {
  const people = joins.flatMap((j) => (j.email === null ? [] : [{ ...j, email: j.email }]));
  const [first] = people;
  if (!first) return 0;
  const { workspaceId } = first;
  // Locked before the waitlist, as a referrer's own confirm does (verifyEntry).
  const codes = people.flatMap((p) => (p.joinRef === null ? [] : [p.joinRef]));
  const referrers = await tx
    .select({ id: waitlistEntry.id, code: waitlistEntry.refCode })
    .from(waitlistEntry)
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.formId, formId),
        inArray(waitlistEntry.refCode, codes),
      ),
    )
    .orderBy(asc(waitlistEntry.id))
    .for("key share");
  const referrerOf = new Map(referrers.map((r) => [r.code, r.id]));
  const [seq] = await tx
    .insert(waitlist)
    .values({ formId, workspaceId, nextSeq: people.length })
    .onConflictDoUpdate({
      target: waitlist.formId,
      set: { nextSeq: sql`${waitlist.nextSeq} + ${people.length}`, updatedAt: now },
      setWhere: eq(waitlist.workspaceId, workspaceId),
    })
    .returning({ next: waitlist.nextSeq });
  if (!seq) throw new Error("waitlist belongs to another workspace");
  const added = await tx
    .insert(waitlistEntry)
    .values(
      people.map((p, i) => ({
        id: uuidv7(),
        workspaceId,
        formId,
        joinSeq: seq.next - people.length + 1 + i,
        submissionId: p.id,
        submissionCreatedAt: p.createdAt,
        emailNormalised: p.email,
        emailCanonical: canonicalEmail(p.email),
        refCode: newRefCode(),
        referredBy: (p.joinRef && referrerOf.get(p.joinRef)) ?? null,
        verifyHeldAt: now,
        createdAt: p.createdAt,
      })),
    )
    .onConflictDoNothing({ target: [waitlistEntry.formId, waitlistEntry.emailNormalised] })
    .returning({ id: waitlistEntry.id });
  return added.length;
}

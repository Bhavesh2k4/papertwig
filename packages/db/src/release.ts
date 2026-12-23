import { currentPeriod, nextPlan, PLANS, type PlanKey } from "@papertwig/core/plans";
import {
  type HiddenMonth,
  type HiddenResponses,
  nextRelease,
  type ReleaseStep,
} from "@papertwig/core/release";
import { periodDays } from "@papertwig/core/usage-notice";
import { canonicalEmail, newRefCode } from "@papertwig/core/waitlist-referral";
import { and, asc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { ownerOf, returnedIn, workspacesOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { accountUsage } from "./schema/usage.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { fanOutResponses } from "./webhook-delivery.ts";
import { userPlan, userPlans } from "./workspace.ts";

// Unlocks the responses a plan's monthly limit hid (submission `over_quota`), once an upgrade
// has room for them, or on the largest plan a new month (Phase 9 slice 5; ARCHITECTURE.md,
// "What a limit held back"), for the jobs Worker. How many, and which month pays: core release.ts nextRelease.
//
// Not a tenant repository: the limit is the account's, so this goes by owner, over all their
// workspaces. The owners come from the stored responses, never from input, and every
// statement here is scoped to one owner's workspaces.

/** Responses shown in one transaction; an account with more takes several. */
const STEP_ROWS = 100;

type Hidden = Omit<HiddenResponses, "limit" | "monthly">;

const rulesOf = (plan: PlanKey) => ({
  limit: PLANS[plan].limits.responses,
  monthly: nextPlan(plan) === null,
});

/** Every account's hidden responses by month, with its counts; or one account's. */
async function readHidden(
  db: Db | Tx,
  period: string,
  userId?: string,
): Promise<Map<string, Hidden>> {
  const only =
    userId === undefined ? sql`` : sql`and ${submission.workspaceId} in ${workspacesOf(userId)}`;
  const result = await db.execute<{
    user_id: string;
    period: string;
    hidden: number;
    counted: number;
    used: number;
    returned: number;
  }>(sql`
    with held as (
      select workspace_id, to_char(created_at at time zone 'UTC', 'YYYY-MM') as period,
        count(*) as hidden
      from ${submission} where status = 'over_quota' ${only}
      group by 1, 2
    ), account as (
      select ${ownerOf(sql`held.workspace_id`)} as user_id, period, sum(hidden)::int as hidden
      from held group by 1, 2
    )
    select account.user_id, account.period, account.hidden,
      coalesce(came.count, 0) as counted, coalesce(month.count, 0) as used,
      ${returnedIn(sql`account.user_id`, period)} as returned
    from account
    left join ${accountUsage} as came on came.user_id = account.user_id
      and came.metric = 'responses' and came.period = account.period
    left join ${accountUsage} as month on month.user_id = account.user_id
      and month.metric = 'responses' and month.period = ${period}
    where account.user_id is not null`);
  const accounts = new Map<string, Hidden & { months: HiddenMonth[] }>();
  for (const { user_id, used, returned, ...row } of result.rows) {
    const account = accounts.get(user_id) ?? { period, used, returned, months: [] };
    account.months.push({ period: row.period, used: row.counted, hidden: row.hidden });
    accounts.set(user_id, account);
  }
  return accounts;
}

/** The accounts, as their owners' ids, with hidden responses there is now room for. */
export async function accountsToRelease(db: Db, now: Date): Promise<string[]> {
  const accounts = await readHidden(db, currentPeriod(now));
  const plans = await userPlans(db, [...accounts.keys()]);
  return [...accounts].flatMap(([userId, hidden]) => {
    return nextRelease({ ...hidden, ...rulesOf(plans.get(userId) ?? "free") }) ? [userId] : [];
  });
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
    const account = (await readHidden(tx, period, userId)).get(userId);
    const plan = await userPlan(tx, userId);
    const step = account && nextRelease({ ...account, ...rulesOf(plan) });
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
 * The step's oldest responses on `formIds` (the locked forms), now accepted. Those from
 * earlier months are added to this month's count; a month's own were counted as they came.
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
        step.kind === "own"
          ? and(gte(submission.createdAt, from), lt(submission.createdAt, until))
          : lt(submission.createdAt, from),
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
  if (step.kind === "returned") {
    await tx
      .update(accountUsage)
      .set({ count: sql`${accountUsage.count} + ${rows.length}` })
      .where(
        and(
          eq(accountUsage.userId, userId),
          eq(accountUsage.metric, "responses"),
          eq(accountUsage.period, step.period),
        ),
      );
  }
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

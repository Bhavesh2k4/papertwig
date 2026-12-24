import type { FormDefinition } from "@papertwig/core";
import type { ExportEntry } from "@papertwig/core/waitlist-owner";
import { DEFAULT_REFERRAL_BOOST } from "@papertwig/core/waitlist-position";
import {
  type AnyColumn,
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  type SQL,
  sql,
} from "drizzle-orm";
import { heldEntry } from "./held-email.ts";
import type { Db } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { dropSubmissions } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the owner's view of a waitlist (Phase 4 slice 6; ARCHITECTURE.md,
// Waitlist owner view): the list in waitlist order, the referral leaderboard, the export
// (in batches, Phase 5 slice 3) and removing an entry. Every statement is scoped by the workspace and the form, and only
// a form of kind `waitlist` is found, so another workspace's form, or a plain form, reads
// as not found and changes nothing.

/** The list's order: placed entries by place, then everyone else in joining order. */
const SEQ_MAX = 2_147_483_647;
const placeKey = (position: AnyColumn) => sql`coalesce(${position}, ${SEQ_MAX})`;

export type WaitlistForm = {
  id: string;
  name: string;
  slug: string;
  live: boolean;
  /** The live version, or the draft before the first publish: the export's questions. */
  definition: FormDefinition;
};

export type WaitlistRow = {
  id: string;
  email: string;
  verifiedAt: Date | null;
  position: number | null;
  joinedAt: Date;
  joinSeq: number;
  counted: number;
  pending: number;
};

export type Leader = { id: string; email: string; counted: number; pending: number };

export type WaitlistPage = {
  form: WaitlistForm;
  joined: number;
  confirmed: number;
  /** Unlocked signups whose confirmation email hasn't gone out yet (held-email.ts). */
  held: number;
  /** Signups past the plan's responses, not on the list until they show (release.ts). */
  hidden: number;
  /** Places one counted referral is worth on this waitlist. */
  boost: number;
  leaders: Leader[];
  rows: WaitlistRow[];
  /** The join number to pass as `after` for the next page, or null on the last one. */
  next: number | null;
};

async function findWaitlistForm(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
): Promise<{ form: WaitlistForm; boost: number } | null> {
  const [row] = await db
    .select({
      id: form.id,
      name: form.name,
      slug: form.slug,
      draft: form.draftSchema,
      live: formVersion.schema,
      boost: waitlist.referralBoost,
    })
    .from(form)
    .leftJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .leftJoin(
      waitlist,
      and(eq(waitlist.workspaceId, form.workspaceId), eq(waitlist.formId, form.id)),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId), eq(form.kind, "waitlist")));
  if (!row) return null;
  return {
    form: {
      id: row.id,
      name: row.name,
      slug: row.slug,
      live: row.live !== null,
      definition: (row.live ?? row.draft) as FormDefinition,
    },
    boost: row.boost ?? DEFAULT_REFERRAL_BOOST,
  };
}

const countedSql = sql<number>`count(*) filter (where ${waitlistEntry.referralCountedAt} is not null)::int`;
const pendingSql = sql<number>`count(*) filter (where ${waitlistEntry.verifiedAt} is null)::int`;

// No self-joins of waitlist_entry: on a freshly filled table (no statistics yet) Postgres
// planned them as a nested loop over every entry for each one (22 s for 10,000 entries).
// Friends are counted on the referrer index alone; names and order are joined up here.

/**
 * Friends who joined through each of `referrers`' codes: counted, and not confirmed yet.
 * A refused referral is in neither.
 */
async function friendCounts(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  referrers: string[],
): Promise<Map<string, { counted: number; pending: number }>> {
  if (referrers.length === 0) return new Map();
  const rows = await db
    .select({ referrer: waitlistEntry.referredBy, counted: countedSql, pending: pendingSql })
    .from(waitlistEntry)
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.formId, formId),
        inArray(waitlistEntry.referredBy, referrers),
      ),
    )
    .groupBy(waitlistEntry.referredBy);
  return new Map(
    rows.flatMap((r) =>
      r.referrer ? [[r.referrer, { counted: r.counted, pending: r.pending }]] : [],
    ),
  );
}

/**
 * The referrers with the most friends counted, then still to confirm, then who joined
 * first (entry ids are UUIDv7, in the order they were made). `mine`: the waitlist's entries.
 */
async function topReferrers(db: Db, mine: SQL | undefined, limit: number): Promise<Leader[]> {
  const top = await db
    .select({ id: waitlistEntry.referredBy, counted: countedSql, pending: pendingSql })
    .from(waitlistEntry)
    .where(and(mine, isNotNull(waitlistEntry.referredBy)))
    .groupBy(waitlistEntry.referredBy)
    .having(sql`${countedSql} > 0 or ${pendingSql} > 0`)
    .orderBy(desc(countedSql), desc(pendingSql), asc(waitlistEntry.referredBy))
    .limit(limit);
  const ids = top.flatMap((t) => (t.id ? [t.id] : []));
  if (ids.length === 0) return [];
  const emails = new Map(
    (
      await db
        .select({ id: waitlistEntry.id, email: waitlistEntry.emailNormalised })
        .from(waitlistEntry)
        .where(and(mine, inArray(waitlistEntry.id, ids)))
    ).map((r) => [r.id, r.email]),
  );
  return top.flatMap(({ id, counted, pending }) => {
    const email = id ? emails.get(id) : undefined;
    return id && email ? [{ id, email, counted, pending }] : [];
  });
}

/**
 * One page of a waitlist for its owner: the counts, the leaderboard (most counted
 * referrals, then most still to confirm, then who joined first) and up to `limit` entries
 * after the one with join number `after`. An `after` that is gone gives an empty page.
 * Null when the form is not one of the workspace's waitlists.
 */
export async function readWaitlistPage(
  workspaceId: WorkspaceId,
  db: Db,
  input: { formId: string; after?: number | undefined; limit: number; leaders: number },
): Promise<WaitlistPage | null> {
  const found = await findWaitlistForm(workspaceId, db, input.formId);
  if (!found) return null;
  const formId = found.form.id;
  const mine = and(eq(waitlistEntry.workspaceId, workspaceId), eq(waitlistEntry.formId, formId));

  const [totals] = await db
    .select({
      joined: sql<number>`count(*)::int`,
      confirmed: sql<number>`count(${waitlistEntry.verifiedAt})::int`,
      held: sql<number>`(count(*) filter (where ${heldEntry(new Date())}))::int`,
    })
    .from(waitlistEntry)
    .where(mine);
  const hidden = await db.$count(
    submission,
    and(
      eq(submission.workspaceId, workspaceId),
      eq(submission.formId, formId),
      eq(submission.status, "over_quota"),
    ),
  );
  const leaders = await topReferrers(db, mine, input.leaders);

  const after: SQL | undefined =
    input.after === undefined
      ? undefined
      : sql`(${placeKey(waitlistEntry.position)}, ${waitlistEntry.joinSeq}) > (
          select coalesce(c.position, ${SEQ_MAX}), c.join_seq from waitlist_entry c
          where c.workspace_id = ${workspaceId} and c.form_id = ${formId}
            and c.join_seq = ${input.after})`;
  const rows = await db
    .select({
      id: waitlistEntry.id,
      email: waitlistEntry.emailNormalised,
      verifiedAt: waitlistEntry.verifiedAt,
      position: waitlistEntry.position,
      joinedAt: waitlistEntry.createdAt,
      joinSeq: waitlistEntry.joinSeq,
    })
    .from(waitlistEntry)
    .where(and(mine, after))
    .orderBy(placeKey(waitlistEntry.position), asc(waitlistEntry.joinSeq))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const friends = await friendCounts(
    workspaceId,
    db,
    formId,
    page.map((r) => r.id),
  );

  return {
    form: found.form,
    joined: totals?.joined ?? 0,
    confirmed: totals?.confirmed ?? 0,
    held: totals?.held ?? 0,
    hidden,
    boost: found.boost,
    leaders,
    rows: page.map((r) => ({ ...r, ...(friends.get(r.id) ?? { counted: 0, pending: 0 }) })),
    next: rows.length > input.limit ? (page.at(-1)?.joinSeq ?? null) : null,
  };
}

/** The waitlist being exported, or null when the form is not one of the workspace's. */
export async function findWaitlistExport(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
): Promise<WaitlistForm | null> {
  return (await findWaitlistForm(workspaceId, db, formId))?.form ?? null;
}

/**
 * One batch of the export (Phase 5 slice 3): up to `limit` entries with a join number
 * above `after` (0 to start), in joining order, with the answers of the response each came
 * from, the email of whoever referred it and its friends' counts. Joining order, not the
 * list's: the positions job may re-rank while an export streams, and a cursor on places
 * could then skip or repeat people (the Place column still sorts them). `next` is the join
 * number to pass as `after`, or null after the last batch. `formId` must come from
 * findWaitlistExport; every statement is still scoped by the workspace.
 */
export async function readWaitlistExportBatch(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  after: number,
  limit: number,
): Promise<{ entries: ExportEntry[]; next: number | null }> {
  const mine = and(eq(waitlistEntry.workspaceId, workspaceId), eq(waitlistEntry.formId, formId));
  const rows = await db
    .select({
      id: waitlistEntry.id,
      email: waitlistEntry.emailNormalised,
      verifiedAt: waitlistEntry.verifiedAt,
      position: waitlistEntry.position,
      joinedAt: waitlistEntry.createdAt,
      joinSeq: waitlistEntry.joinSeq,
      refCode: waitlistEntry.refCode,
      referrer: waitlistEntry.referredBy,
      answers: submission.answers,
    })
    .from(waitlistEntry)
    .innerJoin(
      submission,
      and(
        eq(submission.workspaceId, waitlistEntry.workspaceId),
        eq(submission.createdAt, waitlistEntry.submissionCreatedAt),
        eq(submission.id, waitlistEntry.submissionId),
      ),
    )
    .where(and(mine, gt(waitlistEntry.joinSeq, after)))
    .orderBy(asc(waitlistEntry.joinSeq))
    .limit(limit + 1);
  const batch = rows.slice(0, limit);

  const friends = await friendCounts(
    workspaceId,
    db,
    formId,
    batch.map((r) => r.id),
  );
  const referrers = [...new Set(batch.flatMap((r) => (r.referrer ? [r.referrer] : [])))];
  const emailOf = new Map(
    referrers.length === 0
      ? []
      : (
          await db
            .select({ id: waitlistEntry.id, email: waitlistEntry.emailNormalised })
            .from(waitlistEntry)
            .where(and(mine, inArray(waitlistEntry.id, referrers)))
        ).map((r) => [r.id, r.email]),
  );

  return {
    entries: batch.map(({ id, joinSeq: _, answers, referrer, ...r }) => ({
      ...r,
      referredBy: referrer ? (emailOf.get(referrer) ?? null) : null,
      answers: answers as Record<string, unknown>,
      ...(friends.get(id) ?? { counted: 0, pending: 0 }),
    })),
    next: rows.length > limit ? (batch.at(-1)?.joinSeq ?? null) : null,
  };
}

/**
 * Removes one entry of the workspace's waitlist by deleting the response it came from
 * (its files are detached, as for any deleted response), so the person can join again.
 * The cascade takes the entry; the delete trigger moves the waitlist's positions version,
 * so the positions job re-ranks it; their friends stay, with no referrer. False when the
 * entry is not on this waitlist (gone already, another form's or another workspace's).
 * No lock on the entry: deleting the response locks it, in the same order as a delete from
 * Responses, and an entry gone in between deletes nothing.
 */
export async function removeWaitlistEntry(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  entryId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [entry] = await tx
      .select({ submissionId: waitlistEntry.submissionId })
      .from(waitlistEntry)
      .innerJoin(
        form,
        and(eq(form.workspaceId, waitlistEntry.workspaceId), eq(form.id, waitlistEntry.formId)),
      )
      .where(
        and(
          eq(waitlistEntry.workspaceId, workspaceId),
          eq(waitlistEntry.formId, formId),
          eq(waitlistEntry.id, entryId),
          eq(form.kind, "waitlist"),
        ),
      );
    if (!entry) return false;
    return (await dropSubmissions(workspaceId, tx, formId, [entry.submissionId])) > 0;
  });
}

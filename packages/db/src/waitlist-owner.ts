import type { FormDefinition } from "@papertwig/core";
import { type ExportEntry, FRIENDS_SHOWN } from "@papertwig/core/waitlist-owner";
import { orderOf, type WaitlistOrder } from "@papertwig/core/waitlist-position";
import { type AnyColumn, and, asc, eq, gt, ilike, inArray, lte, type SQL, sql } from "drizzle-orm";
import { heldEntry } from "./held-email.ts";
import { likePattern } from "./like.ts";
import type { Db } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { dropSubmissions } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the owner's view of a waitlist (Phase 4 slice 6; ARCHITECTURE.md,
// Waitlist owner view): the list in waitlist order, the export (in batches, Phase 5 slice 3)
// and removing an entry. Every statement is scoped by the workspace and the form, and only a
// form of kind `waitlist` is found, so another workspace's form, or a plain form, reads as not
// found and changes nothing.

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
  /** The email of whoever's link they joined through, if that person is still listed. */
  referredBy: string | null;
} & Friends;

/** One of the people someone invited; `refused`: confirmed, but never counts (own inbox, disposable). */
export type Friend = {
  email: string;
  place: number | null;
  state: "counted" | "to_confirm" | "refused";
};

/** The people who joined through someone's link. */
export type Friends = {
  /** Confirmed, and counted for them. */
  counted: number;
  pending: number;
  /** Everyone, refused ones included. */
  invited: number;
  /** The first of them (FRIENDS_SHOWN), in joining order. */
  friends: Friend[];
  /** The last one's join number, or 0. */
  lastSeq: number;
};
const NO_FRIENDS: Friends = { counted: 0, pending: 0, invited: 0, friends: [], lastSeq: 0 };

export type WaitlistPage = {
  form: WaitlistForm;
  joined: number;
  confirmed: number;
  /** Unlocked signups whose confirmation email hasn't gone out yet (held-email.ts). */
  held: number;
  /** Signups past the plan's responses, not on the list until they show (release.ts). */
  hidden: number;
  /** Who gets in first. */
  order: WaitlistOrder;
  /** Everyone the search matches; all who joined without one. */
  matched: number;
  rows: WaitlistRow[];
  /** The join number to pass as `after` for the next page, or null on the last one. */
  next: number | null;
};

async function findWaitlistForm(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
): Promise<{ form: WaitlistForm; order: WaitlistOrder } | null> {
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
    order: orderOf(row.boost),
  };
}

const countedSql = sql<number>`count(*) filter (where ${waitlistEntry.referralCountedAt} is not null)::int`;
const pendingSql = sql<number>`count(*) filter (where ${waitlistEntry.verifiedAt} is null)::int`;

// No self-joins of waitlist_entry: on a freshly filled table (no statistics yet) Postgres
// planned them as a nested loop over every entry for each one (22 s for 10,000 entries).
// Friends are counted on the referrer index alone; names and order are joined up here.

/**
 * Friends who joined through each of `referrers`' codes: counted, and not confirmed yet (a
 * refused referral is in neither), and who they are.
 */
async function friendsOf(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  referrers: string[],
): Promise<Map<string, Friends>> {
  if (referrers.length === 0) return new Map();
  const rows = await db
    .select({
      referrer: waitlistEntry.referredBy,
      counted: countedSql,
      pending: pendingSql,
      invited: sql<number>`count(*)::int`,
      friends: sql<Friend[]>`(array_agg(jsonb_build_object(
        'email', ${waitlistEntry.emailNormalised}, 'place', ${waitlistEntry.position},
        'state', case when ${waitlistEntry.verifiedAt} is null then 'to_confirm'
          when ${waitlistEntry.referralCountedAt} is null then 'refused' else 'counted' end
      ) order by ${waitlistEntry.joinSeq}))[1:${sql.raw(String(FRIENDS_SHOWN))}]`,
      lastSeq: sql<number>`max(${waitlistEntry.joinSeq})`,
    })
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
    rows.flatMap(({ referrer, ...friends }) => (referrer ? [[referrer, friends]] : [])),
  );
}

/** The emails of these entries of the waitlist (`mine`), by id. */
async function emailsOf(
  db: Db,
  mine: SQL | undefined,
  ids: (string | null)[],
): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.flatMap((id) => (id ? [id] : [])))];
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ id: waitlistEntry.id, email: waitlistEntry.emailNormalised })
    .from(waitlistEntry)
    .where(and(mine, inArray(waitlistEntry.id, wanted)));
  return new Map(rows.map((r) => [r.id, r.email]));
}

/**
 * One page of a waitlist for its owner: the counts and up to `limit` entries
 * after the one with join number `after` (AI apps) or after the first `skip`
 * (the tab's pages), only those with `q` in their email when it is given. An
 * `after` that is gone gives an empty page.
 * Null when the form is not one of the workspace's waitlists.
 */
export async function readWaitlistPage(
  workspaceId: WorkspaceId,
  db: Db,
  input: {
    formId: string;
    after?: number | undefined;
    skip?: number;
    q?: string;
    limit: number;
  },
): Promise<WaitlistPage | null> {
  const found = await findWaitlistForm(workspaceId, db, input.formId);
  if (!found) return null;
  const formId = found.form.id;
  const mine = and(eq(waitlistEntry.workspaceId, workspaceId), eq(waitlistEntry.formId, formId));

  const match = input.q ? ilike(waitlistEntry.emailNormalised, likePattern(input.q)) : undefined;
  const [totals] = await db
    .select({
      matched: match
        ? sql<number>`(count(*) filter (where ${match}))::int`
        : sql<number>`count(*)::int`,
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
      referrer: waitlistEntry.referredBy,
    })
    .from(waitlistEntry)
    .where(and(mine, after, match))
    .orderBy(placeKey(waitlistEntry.position), asc(waitlistEntry.joinSeq))
    .offset(input.skip ?? 0)
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const friends = await friendsOf(
    workspaceId,
    db,
    formId,
    page.map((r) => r.id),
  );
  const invitedBy = await emailsOf(
    db,
    mine,
    page.map((r) => r.referrer),
  );

  return {
    form: found.form,
    joined: totals?.joined ?? 0,
    confirmed: totals?.confirmed ?? 0,
    held: totals?.held ?? 0,
    hidden,
    order: found.order,
    matched: totals?.matched ?? 0,
    rows: page.map(({ referrer, ...r }) => ({
      ...r,
      referredBy: referrer ? (invitedBy.get(referrer) ?? null) : null,
      ...(friends.get(r.id) ?? NO_FRIENDS),
    })),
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

  const friends = await friendsOf(
    workspaceId,
    db,
    formId,
    batch.map((r) => r.id),
  );
  const invitedBy = await emailsOf(
    db,
    mine,
    batch.map((r) => r.referrer),
  );

  return {
    entries: batch.map(({ id, joinSeq: _, answers, referrer, ...r }) => ({
      ...r,
      referredBy: referrer ? (invitedBy.get(referrer) ?? null) : null,
      answers: answers as Record<string, unknown>,
      counted: friends.get(id)?.counted ?? 0,
      pending: friends.get(id)?.pending ?? 0,
    })),
    next: rows.length > limit ? (batch.at(-1)?.joinSeq ?? null) : null,
  };
}

/**
 * Removes one entry of the workspace's waitlist by deleting the response it came from
 * (its files are detached, as for any deleted response), so the person can join again.
 * The cascade takes the entry; the delete trigger moves the waitlist's positions version,
 * so the positions job re-ranks it. Their friends stay, with no referrer, unless
 * `friendsUpTo` is given: then those with a join number up to it go too. Returns how many
 * people went: 0 when the entry is not on this waitlist (gone already, another form's or
 * another workspace's).
 * No lock on the entry: deleting the response locks it, in the same order as a delete from
 * Responses, and an entry gone in between deletes nothing.
 */
export async function removeWaitlistEntry(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  entryId: string,
  friendsUpTo?: number,
): Promise<number> {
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
    if (!entry) return 0;
    const friends =
      friendsUpTo === undefined
        ? []
        : await tx
            .select({ submissionId: waitlistEntry.submissionId })
            .from(waitlistEntry)
            .where(
              and(
                eq(waitlistEntry.workspaceId, workspaceId),
                eq(waitlistEntry.formId, formId),
                eq(waitlistEntry.referredBy, entryId),
                lte(waitlistEntry.joinSeq, friendsUpTo),
              ),
            );
    const ids = [entry, ...friends].map((e) => e.submissionId);
    return dropSubmissions(workspaceId, tx, formId, ids);
  });
}

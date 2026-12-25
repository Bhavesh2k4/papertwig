import { currentPeriod, type FormDefinition, type Question } from "@papertwig/core";
import type { FormKind } from "@papertwig/core/form-templates";
import type { InboxView } from "@papertwig/core/inbox";
import { and, asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { addAccountUsage } from "./account.ts";
import { likePattern } from "./like.ts";
import type { Db, Tx } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for responses (Phase 3 slice 8, the inbox). Every function takes the
// workspace id first and scopes every statement by it and by the form, so a form or
// response of another workspace reads as not found and changes nothing. Responses past
// the plan's cap (`over_quota`) are hidden (PRODUCT.md): never listed, opened, moved or
// deleted here, only counted. Visitors' responses are stored by public-submission.ts.

export type InboxRow = {
  id: string;
  createdAt: Date;
  answers: Record<string, unknown>;
  /** The questions of the version they answered. */
  questions: Question[];
};

export type InboxPage = {
  form: { id: string; name: string; kind: FormKind; live: FormDefinition | null };
  rows: InboxRow[];
  /** The id to pass as `before` for the next page, or null on the last one. */
  next: string | null;
  /** How many the search finds in this view; all of the view's without one. */
  matched: number;
  counts: Record<InboxView, number>;
  /** Responses kept past the plan's cap, which the owner cannot see. */
  hidden: number;
};

export type InboxQueryInput = {
  formId: string;
  view: InboxView;
  q: string;
  before?: string | undefined;
  skip?: number;
  limit: number;
};

const STATUS: Record<InboxView, "accepted" | "spam"> = { inbox: "accepted", spam: "spam" };

/**
 * One page of a form's responses, newest first. `q` matches the text of any answer or
 * hidden field (choice answers match their option ids, not their labels). `before` (AI apps) is
 * the last id of the previous page; an id that is gone (deleted meanwhile) gives an empty page.
 * `skip` (the tab's numbered pages) leaves out that many of the newest.
 * Null when the form is not the workspace's.
 */
export async function listSubmissions(
  workspaceId: WorkspaceId,
  db: Db,
  input: InboxQueryInput,
): Promise<InboxPage | null> {
  const [found] = await db
    .select({ id: form.id, name: form.name, kind: form.kind, live: formVersion.schema })
    .from(form)
    .leftJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, input.formId)));
  if (!found) return null;

  const mine = and(eq(submission.workspaceId, workspaceId), eq(submission.formId, found.id));
  const pattern = likePattern(input.q);
  const search =
    input.q === ""
      ? undefined
      : sql`(exists (select 1 from jsonb_each_text(${submission.answers}) a where a.value ilike ${pattern})
          or exists (select 1 from jsonb_each_text(${submission.hidden}) h where h.value ilike ${pattern}))`;
  const after =
    input.before === undefined
      ? undefined
      : sql`(${submission.createdAt}, ${submission.id}) < (
          select s.created_at, s.id from submission s
          where s.workspace_id = ${workspaceId} and s.form_id = ${found.id} and s.id = ${input.before})`;

  const shown = and(mine, eq(submission.status, STATUS[input.view]), search);
  const rows = await db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      answers: submission.answers,
      versionId: submission.versionId,
    })
    .from(submission)
    .where(and(shown, after))
    .orderBy(desc(submission.createdAt), desc(submission.id))
    .offset(input.skip ?? 0)
    .limit(input.limit + 1);
  const byStatus = await db
    .select({ status: submission.status, n: count() })
    .from(submission)
    .where(mine)
    .groupBy(submission.status);
  const total = (status: string) => byStatus.find((s) => s.status === status)?.n ?? 0;
  const counts = { inbox: total(STATUS.inbox), spam: total(STATUS.spam) };

  const page = rows.slice(0, input.limit);
  const versionIds = [...new Set(page.map((r) => r.versionId))];
  const versions = versionIds.length
    ? await db
        .select({ id: formVersion.id, schema: formVersion.schema })
        .from(formVersion)
        .where(and(eq(formVersion.workspaceId, workspaceId), inArray(formVersion.id, versionIds)))
    : [];
  const questions = new Map(
    versions.map((v) => [v.id, (v.schema as FormDefinition).questions] as const),
  );
  return {
    form: {
      id: found.id,
      name: found.name,
      kind: found.kind,
      live: (found.live as FormDefinition | null) ?? null,
    },
    rows: page.map(({ versionId, ...r }) => ({
      ...r,
      answers: r.answers as Record<string, unknown>,
      questions: questions.get(versionId) ?? [],
    })),
    next: rows.length > input.limit ? (page.at(-1)?.id ?? null) : null,
    matched: search ? await db.$count(submission, shown) : counts[input.view],
    counts,
    hidden: total("over_quota"),
  };
}

export type ResponseFile = { id: string; questionId: string | null; name: string; size: number };

export type ResponseRecord = {
  id: string;
  createdAt: Date;
  status: "accepted" | "spam";
  answers: Record<string, unknown>;
  hidden: Record<string, string>;
  variables: Record<string, number>;
  form: { id: string; name: string };
  /** The version the visitor answered, so the answers match their questions. */
  version: { number: number; schema: FormDefinition };
  files: ResponseFile[];
};

/** One response of the workspace's form, with its version and files; null if not visible. */
export async function getSubmission(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  id: string,
): Promise<ResponseRecord | null> {
  const [row] = await db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      status: submission.status,
      answers: submission.answers,
      hidden: submission.hidden,
      variables: submission.variables,
      formName: form.name,
      number: formVersion.number,
      schema: formVersion.schema,
    })
    .from(submission)
    .innerJoin(
      form,
      and(eq(form.workspaceId, submission.workspaceId), eq(form.id, submission.formId)),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, submission.workspaceId),
        eq(formVersion.formId, submission.formId),
        eq(formVersion.id, submission.versionId),
      ),
    )
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        eq(submission.id, id),
      ),
    );
  if (!row || row.status === "over_quota") return null;
  const files = await db
    .select({ id: upload.id, questionId: upload.questionId, name: upload.name, size: upload.size })
    .from(upload)
    .where(
      and(
        eq(upload.workspaceId, workspaceId),
        eq(upload.formId, formId),
        eq(upload.submissionId, row.id),
        eq(upload.submissionCreatedAt, row.createdAt),
      ),
    )
    .orderBy(asc(upload.createdAt), asc(upload.id));
  return {
    id: row.id,
    createdAt: row.createdAt,
    status: row.status,
    answers: row.answers as Record<string, unknown>,
    hidden: row.hidden as Record<string, string>,
    variables: row.variables as Record<string, number>,
    form: { id: formId, name: row.formName },
    version: { number: row.number, schema: row.schema as FormDefinition },
    files,
  };
}

/**
 * The names of the files these responses of the workspace's form carry, by upload id
 * (Phase 8b list_responses: an AI app sees file names, never the files).
 */
export async function responseFileNames(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  submissionIds: readonly string[],
): Promise<Map<string, string>> {
  if (submissionIds.length === 0) return new Map();
  const rows = await db
    .select({ id: upload.id, name: upload.name })
    .from(upload)
    .where(
      and(
        eq(upload.workspaceId, workspaceId),
        eq(upload.formId, formId),
        isNotNull(upload.submissionId),
        inArray(upload.submissionId, [...submissionIds]),
      ),
    );
  return new Map(rows.map((r) => [r.id, r.name]));
}

const visible = (workspaceId: WorkspaceId, formId: string, ids: string[]) =>
  and(
    eq(submission.workspaceId, workspaceId),
    eq(submission.formId, formId),
    inArray(submission.id, ids),
    inArray(submission.status, ["accepted", "spam"]),
  );

/**
 * Deletes the form's visible responses among `ids`; returns how many went. Their files
 * are detached first (no cascade): the jobs Worker's sweep then deletes the rows and the
 * stored objects, within a day. Their idempotency keys go with them (cascade). Usage is
 * not given back: it counts responses received.
 */
export async function deleteSubmissions(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  return db.transaction(async (tx) => {
    const gone = await tx
      .select({ id: submission.id })
      .from(submission)
      .where(visible(workspaceId, formId, ids))
      .for("update");
    return dropSubmissions(
      workspaceId,
      tx,
      formId,
      gone.map((g) => g.id),
    );
  });
}

/**
 * Deletes the form's responses among `ids`, whatever their status, inside the caller's
 * transaction (which has locked them): their files are detached first, as above. Also
 * used to remove a waitlist entry with the response it came from (waitlist-owner.ts).
 */
export async function dropSubmissions(
  workspaceId: WorkspaceId,
  tx: Tx,
  formId: string,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  await tx
    .update(upload)
    .set({ submissionId: null, submissionCreatedAt: null })
    .where(
      and(
        eq(upload.workspaceId, workspaceId),
        eq(upload.formId, formId),
        isNotNull(upload.submissionId),
        inArray(upload.submissionId, ids),
      ),
    );
  const deleted = await tx
    .delete(submission)
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        inArray(submission.id, ids),
      ),
    )
    .returning({ id: submission.id });
  return deleted.length;
}

/** Moves the form's Inbox responses among `ids` to Spam; returns how many moved. */
export async function markSubmissionsSpam(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  const moved = await db
    .update(submission)
    .set({ status: "spam" })
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        inArray(submission.id, ids),
        eq(submission.status, "accepted"),
      ),
    )
    .returning({ id: submission.id });
  return moved.length;
}

export type RestoreResult = { restored: number; overQuota: number };

/**
 * Moves the form's Spam responses among `ids` back. One never counted (the honeypot's)
 * is counted now, in this month, and past `responsesLimit` (core lockedPast) is kept hidden
 * as `over_quota`, as if it had just arrived; one already counted goes back to the Inbox without counting
 * again. Locked first, so two restores of the same response count it once.
 */
export async function restoreSubmissions(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  ids: string[],
  rules: { responsesLimit: number | null; now: Date },
): Promise<RestoreResult> {
  if (ids.length === 0) return { restored: 0, overQuota: 0 };
  return db.transaction(async (tx) => {
    const spam = await tx
      .select({ id: submission.id, counted: submission.counted })
      .from(submission)
      .where(
        and(
          eq(submission.workspaceId, workspaceId),
          eq(submission.formId, formId),
          inArray(submission.id, ids),
          eq(submission.status, "spam"),
        ),
      )
      .orderBy(asc(submission.createdAt), asc(submission.id))
      .for("update");
    const fresh = spam.filter((s) => !s.counted).map((s) => s.id);
    const recounted = spam.filter((s) => s.counted).map((s) => s.id);

    let overQuota: string[] = [];
    if (fresh.length > 0) {
      const [row] = await tx
        .insert(usageCounter)
        .values({
          workspaceId,
          metric: "responses",
          period: currentPeriod(rules.now),
          count: fresh.length,
        })
        .onConflictDoUpdate({
          target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
          set: { count: sql`${usageCounter.count} + ${fresh.length}`, updatedAt: rules.now },
        })
        .returning({ count: usageCounter.count });
      // The limit is the account's: all of the owner's workspaces this month.
      const month =
        (await addAccountUsage(
          tx,
          workspaceId,
          "responses",
          currentPeriod(rules.now),
          fresh.length,
        )) ??
        row?.count ??
        fresh.length;
      const before = month - fresh.length;
      // The k-th newly counted response is number before + k this month.
      const limit = rules.responsesLimit;
      overQuota = limit === null ? [] : fresh.filter((_, k) => before + k + 1 > limit);
    }
    const accepted = [...recounted, ...fresh.filter((id) => !overQuota.includes(id))];
    const scope = and(eq(submission.workspaceId, workspaceId), eq(submission.formId, formId));
    if (accepted.length > 0) {
      await tx
        .update(submission)
        .set({ status: "accepted", counted: true })
        .where(and(scope, inArray(submission.id, accepted)));
    }
    if (overQuota.length > 0) {
      await tx
        .update(submission)
        .set({ status: "over_quota", counted: true })
        .where(and(scope, inArray(submission.id, overQuota)));
    }
    return { restored: spam.length, overQuota: overQuota.length };
  });
}

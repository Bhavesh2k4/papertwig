import { currentPeriod } from "@papertwig/core/plans";
import type { AnswerUploads } from "@papertwig/core/submit";
import { WEBHOOK_EVENT } from "@papertwig/core/webhook-rules";
import { and, arrayContains, count, eq, exists, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { accountUsed, addAccountUsage } from "./account.ts";
import { countLocked } from "./extra-responses.ts";
import { type Db, insertResolvedOutbox } from "./outbox.ts";
import { olderProjects } from "./project.ts";
import { addEntry, isEntryTaken, lockEntry, rejoin, type WaitlistJoin } from "./public-waitlist.ts";
import { form, formVersion } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submission, submissionKey } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { usageCounter } from "./schema/usage.ts";
import { webhookEndpoint, webhookEndpointForm } from "./schema/webhook.ts";

// Responses as the pages Worker stores them (Phase 3 slice 7; ARCHITECTURE.md, Submit).
// Not a tenant repository: a visitor has no signed-in workspace. The workspace comes from
// the published form the host and path resolve to (findSubmitTarget), never from request
// input (AGENTS.md); every later statement is scoped by it. The inbox (slice 8) reads
// responses through a tenant repository.

export type SubmitTarget = {
  workspaceId: string;
  formId: string;
  versionId: string;
  schema: unknown;
  /** The form's password hash, when it has one (builder refresh). */
  passwordHash: string | null;
  kind: "form" | "waitlist";
  /** The form's name, for the waitlist's confirmation email. */
  name: string;
  /** Projects of the workspace made before this form's (core isLocked). */
  olderProjects: number;
};

/**
 * The version `versionId` of the published form at `<projectSlug>`'s `/<formSlug>`: the
 * version the visitor's page showed. It may be older than the live one (the owner
 * republished meanwhile); the response is checked against it and points at it. Null when
 * the project, the form or that version of it is not there, or the form is not published.
 */
export async function findSubmitTarget(
  db: Db,
  projectSlug: string,
  formSlug: string,
  versionId: string,
): Promise<SubmitTarget | null> {
  const [row] = await db
    .select({
      workspaceId: form.workspaceId,
      formId: form.id,
      versionId: formVersion.id,
      schema: formVersion.schema,
      passwordHash: form.passwordHash,
      kind: form.kind,
      name: form.name,
      olderProjects,
    })
    .from(project)
    .innerJoin(
      form,
      and(
        eq(form.workspaceId, project.workspaceId),
        eq(form.projectId, project.id),
        eq(form.slug, formSlug),
        eq(form.status, "published"),
      ),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.formId, form.id),
        eq(formVersion.id, versionId),
      ),
    )
    .where(eq(project.slug, projectSlug));
  return row ?? null;
}

/**
 * How many responses the form has, spam left out: what "close after a number of
 * responses" counts. The workspace and form come from findSubmitTarget or the live form.
 */
export async function countResponses(db: Db, workspaceId: string, formId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(submission)
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        ne(submission.status, "spam"),
      ),
    );
  return row?.n ?? 0;
}

/** True when a response with this idempotency key is already stored for the form. */
export async function submissionExists(
  db: Db,
  workspaceId: string,
  formId: string,
  idempotencyKey: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: submissionKey.submissionId })
    .from(submissionKey)
    .where(
      and(
        eq(submissionKey.workspaceId, workspaceId),
        eq(submissionKey.formId, formId),
        eq(submissionKey.idempotencyKey, idempotencyKey),
      ),
    );
  return row !== undefined;
}

export type NewSubmission = {
  formId: string;
  versionId: string;
  idempotencyKey: string;
  answers: Record<string, unknown>;
  hidden: Record<string, string>;
  /** What the form's variables came to, as the server worked them out (core checkSubmission). */
  variables: Record<string, number>;
  /** The email a code proved is theirs ("Verify email"), lower case. */
  provedEmail?: string | null;
  /** The honeypot was filled: stored as spam, not counted. */
  spam: boolean;
  uploads: AnswerUploads[];
  /**
   * Past this many in the month a response is stored as over_quota (core lockedPast); null on
   * the plan that locks none.
   */
  responsesLimit: number | null;
  /** The most the account takes past its plan's (extra-responses.ts): then nothing is stored. */
  most?: { locked: number } | { month: number };
  /** The plan's bytes of files in one response. */
  submissionFileBytes: number;
  /** "Close after a number of responses": refuse once the form has this many. */
  maxResponses?: number;
  /** A waitlist's email and confirmation link (Phase 4 slice 2); not for spam. */
  waitlist?: WaitlistJoin;
  /**
   * With it, an accepted response writes a webhook.fanout job (Phase 5 slice 4), sealed
   * with `key`, if the workspace has an endpoint turned on.
   */
  webhooks?: { key: CryptoKey };
  /**
   * The emails an accepted response sends (Phase 6 slice 4b), as the published form and
   * the plan have them: the owners' instant email and the thank-you email. The owners' stops
   * past `notifyLimit` responses in the account's month (owner, 2026-12-24). Their jobs are
   * sealed with `key`.
   */
  emails?: { notify: boolean; notifyLimit: number; thankYou: boolean; key: CryptoKey };
  now: Date;
};

export type SubmissionStatus = "accepted" | "over_quota" | "spam";

export type StoreSubmissionResult =
  /**
   * `jobId`: a waitlist.verify_email job to enqueue, or null. `webhookJobId`: a
   * webhook.fanout job to enqueue, or null. `emailJobIds`: response.notify and
   * response.thank_you jobs to enqueue. `again`: the email was already on the
   * waitlist, so `id` is the response that put it there and nothing new was stored.
   */
  | {
      ok: true;
      duplicate: false;
      id: string;
      status: SubmissionStatus;
      jobId: string | null;
      webhookJobId: string | null;
      emailJobIds: string[];
      again?: true;
    }
  | { ok: true; duplicate: true }
  | { ok: false; error: "files" | "files_too_big" | "form_not_found" | "full" | "stopped" };

class Rollback extends Error {
  constructor(readonly result: StoreSubmissionResult) {
    super("rollback");
  }
}

/**
 * Stores one response in one transaction: counts it (unless spam), inserts it and its
 * idempotency key, and attaches its uploads. A key already there (a double click, a retry)
 * rolls everything back and is `duplicate`, so one response is stored and counted once.
 * The uploads must be this form's unattached answer files for those very questions, all of
 * them, within the plan's bytes per response; otherwise nothing is stored. Longer than
 * usual on purpose: the steps share one transaction, and their order is the point.
 *
 * A waitlist response (Phase 4 slice 2) whose email is already listed stores and counts
 * nothing (waitlist.ts rejoin) and looks the same to the visitor. A new email adds an
 * entry and its confirmation job, if the response is accepted (not over the cap).
 */
export async function storeSubmission(
  db: Db,
  workspaceId: string,
  input: NewSubmission,
): Promise<StoreSubmissionResult> {
  try {
    return await db.transaction(async (tx): Promise<StoreSubmissionResult> => {
      if (input.maxResponses !== undefined && !input.spam) {
        // The form row's lock makes responses to a capped form take turns, so two at once
        // cannot both take the last place.
        await tx
          .select({ id: form.id })
          .from(form)
          .where(and(eq(form.workspaceId, workspaceId), eq(form.id, input.formId)))
          .for("update");
        if ((await countResponses(tx, workspaceId, input.formId)) >= input.maxResponses) {
          throw new Rollback({ ok: false, error: "full" });
        }
      }
      const join = input.spam ? undefined : input.waitlist;
      const listed = join && (await lockEntry(tx, workspaceId, input.formId, join.email));
      if (join && listed) {
        const again = await rejoin(tx, workspaceId, { ...input, join }, listed);
        if (again.keyTaken) throw new Rollback({ ok: true, duplicate: true });
        const id = listed.submissionId;
        return {
          ok: true,
          duplicate: false,
          id,
          status: "accepted",
          jobId: again.jobId,
          webhookJobId: null,
          emailJobIds: [],
          again: true,
        };
      }
      let status: SubmissionStatus = "spam";
      let month = 0;
      if (!input.spam) {
        // One statement, so concurrent responses never lose a count (as usage.ts addUsage).
        const [counted] = await tx
          .insert(usageCounter)
          .values({ workspaceId, metric: "responses", period: currentPeriod(input.now), count: 1 })
          .onConflictDoUpdate({
            target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
            set: { count: sql`${usageCounter.count} + 1`, updatedAt: input.now },
          })
          .returning({ count: usageCounter.count });
        // The limit is the account's: all of the owner's workspaces this month.
        const period = currentPeriod(input.now);
        month =
          (await addAccountUsage(tx, workspaceId, "responses", period, 1)) ?? counted?.count ?? 0;
        status =
          input.responsesLimit !== null && month > input.responsesLimit ? "over_quota" : "accepted";
      }
      // After the account's month is locked above, so two at once can't both take the last place.
      if (input.most && (await isStopped(tx, workspaceId, input.most, input))) {
        throw new Rollback({ ok: false, error: "stopped" });
      }

      const id = uuidv7();
      const createdAt = input.now;
      await tx.insert(submission).values({
        id,
        workspaceId,
        createdAt,
        formId: input.formId,
        versionId: input.versionId,
        answers: input.answers,
        hidden: input.hidden,
        variables: input.variables,
        email: input.waitlist?.email ?? null,
        provedEmail: input.provedEmail ?? null,
        // Kept for when a hidden signup is released (release.ts); an accepted one has it on
        // its entry.
        joinRef: status === "over_quota" ? (join?.ref ?? null) : null,
        status,
        counted: !input.spam,
        // Spam and hidden responses never go into the daily summary (slice 9).
        alertedAt: status === "accepted" ? null : createdAt,
      });
      const keyed = await tx
        .insert(submissionKey)
        .values({
          workspaceId,
          formId: input.formId,
          idempotencyKey: input.idempotencyKey,
          submissionId: id,
          submissionCreatedAt: createdAt,
        })
        .onConflictDoNothing()
        .returning({ id: submissionKey.submissionId });
      if (keyed.length === 0) throw new Rollback({ ok: true, duplicate: true });

      const wanted = input.uploads.reduce((n, u) => n + u.ids.length, 0);
      if (wanted > 0) {
        const attached = await tx
          .update(upload)
          .set({ submissionId: id, submissionCreatedAt: createdAt })
          .where(
            and(
              eq(upload.workspaceId, workspaceId),
              eq(upload.formId, input.formId),
              eq(upload.purpose, "answer"),
              isNull(upload.submissionId),
              or(
                ...input.uploads.map((u) =>
                  and(eq(upload.questionId, u.questionId), inArray(upload.id, u.ids)),
                ),
              ),
            ),
          )
          .returning({ size: upload.size });
        if (attached.length !== wanted) throw new Rollback({ ok: false, error: "files" });
        const bytes = attached.reduce((n, a) => n + a.size, 0);
        if (bytes > input.submissionFileBytes) {
          throw new Rollback({ ok: false, error: "files_too_big" });
        }
      }
      const jobId =
        join && status === "accepted"
          ? await addEntry(tx, workspaceId, {
              formId: input.formId,
              submissionId: id,
              createdAt,
              join,
            })
          : null;
      const webhookJobId =
        input.webhooks &&
        status === "accepted" &&
        (await hasActiveWebhook(tx, workspaceId, input.formId))
          ? (
              await insertResolvedOutbox(workspaceId, tx, input.webhooks.key, "webhook.fanout", {
                submissionId: id,
                createdAt: createdAt.toISOString(),
              })
            ).id
          : null;
      const emailJobIds: string[] = [];
      if (input.emails && status === "accepted") {
        const { key, notifyLimit, thankYou } = input.emails;
        const notify = input.emails.notify && month <= notifyLimit;
        const data = { submissionId: id, createdAt: createdAt.toISOString() };
        for (const topic of [
          ...(notify ? (["response.notify"] as const) : []),
          ...(thankYou ? (["response.thank_you"] as const) : []),
        ]) {
          emailJobIds.push((await insertResolvedOutbox(workspaceId, tx, key, topic, data)).id);
        }
      }
      return { ok: true, duplicate: false, id, status, jobId, webhookJobId, emailJobIds };
    });
  } catch (err) {
    if (err instanceof Rollback) return err.result;
    // Another response with this email got in first: run again, now as a second join
    // (the entry is there, so this cannot fail the same way twice).
    if (input.waitlist && isEntryTaken(err)) return storeSubmission(db, workspaceId, input);
    if (isFormGone(err)) return { ok: false, error: "form_not_found" };
    throw err;
  }
}

/** Whether the account has all the plan takes; a response not spam is in the month already. */
async function isStopped(
  tx: Db,
  workspaceId: string,
  most: NonNullable<NewSubmission["most"]>,
  { spam, now }: Pick<NewSubmission, "spam" | "now">,
): Promise<boolean> {
  if ("locked" in most) return (await countLocked(tx, workspaceId, most.locked)) >= most.locked;
  const month = await accountUsed(tx, workspaceId, "responses", currentPeriod(now));
  return spam ? month >= most.month : month > most.month;
}

// The submit path's cheap check before a webhook job (Phase 5 slice 4): an endpoint turned
// on that receives this form (Phase 5b). Kept here, not in webhook-delivery.ts, so the
// pages Worker never loads the signing code. The job applies the plan's limit.
async function hasActiveWebhook(tx: Db, workspaceId: string, formId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: webhookEndpoint.id })
    .from(webhookEndpoint)
    .where(
      and(
        eq(webhookEndpoint.workspaceId, workspaceId),
        eq(webhookEndpoint.active, true),
        arrayContains(webhookEndpoint.events, [WEBHOOK_EVENT]),
        or(
          eq(webhookEndpoint.allForms, true),
          exists(
            tx
              .select({ one: sql`1` })
              .from(webhookEndpointForm)
              .where(
                and(
                  eq(webhookEndpointForm.workspaceId, workspaceId),
                  eq(webhookEndpointForm.endpointId, webhookEndpoint.id),
                  eq(webhookEndpointForm.formId, formId),
                ),
              ),
          ),
        ),
      ),
    )
    .limit(1);
  return row !== undefined;
}

// The form or version was deleted between the lookup and the insert (their foreign keys).
function isFormGone(err: unknown): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (
      pg.code === "23503" &&
      (pg.constraint === "submission_form_fk" || pg.constraint === "submission_version_fk")
    ) {
      return true;
    }
  }
  return false;
}

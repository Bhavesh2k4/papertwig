import {
  type FormDefinition,
  type FormProblem,
  formSlug,
  freeSlug,
  type PlanKey,
  publishProblems,
} from "@papertwig/core";
import { availability, formPictures } from "@papertwig/core/form-access";
import type { FormKind } from "@papertwig/core/form-templates";
import { and, count, desc, eq, inArray, isNotNull, like, max, ne, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { deleteFormStats } from "./form-stats.ts";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueFilesDelete } from "./upload.ts";

// Tenant repository for forms (Phase 3 slices 4 and 5). Every function takes the workspace
// id first and scopes every statement by it, so a form or project id from another
// workspace reads as not found and changes nothing. Callers check drafts with core's
// FormDraft; this module stores what it is given. Publishing checks the draft itself
// (core's publishProblems), because it reads the draft inside its own transaction.

export type FormSummary = {
  id: string;
  kind: FormKind;
  name: string;
  slug: string;
  status: "draft" | "published";
  projectId: string;
  projectName: string;
  projectSlug: string;
  questionCount: number;
  updatedAt: Date;
};

export type FormRecord = FormSummary & {
  draft: FormDefinition;
  revision: number;
  /** The live version, and whether the saved draft is still the same as it. */
  published: { number: number; upToDate: boolean } | null;
  /** Visitors must type a password to see the form. */
  hasPassword: boolean;
};

export type CreateFormResult =
  | { ok: true; id: string }
  | { ok: false; error: "project_not_found" }
  /** A project has one waitlist; `id` is the one it has. */
  | { ok: false; error: "waitlist_exists"; id: string };
export type SaveDraftResult =
  | { ok: true; revision: number }
  | { ok: false; error: "not_found" | "conflict" };
/** `jobIds`: outbox rows to enqueue (KV copies and stored files to remove); often none. */
export type DeleteFormResult = { ok: true; jobIds: string[] } | { ok: false; error: "not_found" };
export type PublishResult =
  /** `jobId` is the form.snapshot outbox row to enqueue. */
  | { ok: true; number: number; versionId: string; jobId: string }
  | { ok: false; error: "not_found" | "conflict" }
  | { ok: false; error: "invalid"; problems: FormProblem[] };

const summary = {
  id: form.id,
  kind: form.kind,
  name: form.name,
  slug: form.slug,
  status: form.status,
  projectId: form.projectId,
  projectName: project.name,
  projectSlug: project.slug,
  questionCount: sql<number>`jsonb_array_length(${form.draftSchema} -> 'questions')`.mapWith(
    Number,
  ),
  updatedAt: form.updatedAt,
};

/** The workspace's forms, most recently changed first. */
export async function listForms(workspaceId: WorkspaceId, db: Db): Promise<FormSummary[]> {
  return db
    .select(summary)
    .from(form)
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(eq(form.workspaceId, workspaceId))
    .orderBy(desc(form.updatedAt), desc(form.id));
}

/**
 * The published forms whose own settings stop them taking responses now: switched off, past
 * their closing time, or full. The public page asks the same (core availability).
 */
export async function closedForms(
  workspaceId: WorkspaceId,
  db: Db,
  now = new Date(),
): Promise<ReadonlySet<string>> {
  const live = await db
    .select({ id: form.id, schema: formVersion.schema })
    .from(form)
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(
      and(
        eq(form.workspaceId, workspaceId),
        isNotNull(sql`coalesce(${formVersion.schema} #> '{settings,closed}',
          ${formVersion.schema} #> '{settings,closeAt}',
          ${formVersion.schema} #> '{settings,maxResponses}')`),
      ),
    );
  const capped = live.filter((f) => (f.schema as FormDefinition).settings?.maxResponses);
  const taken = new Map<string, number>();
  if (capped.length > 0) {
    const rows = await db
      .select({ id: submission.formId, n: count() })
      .from(submission)
      .where(
        and(
          eq(submission.workspaceId, workspaceId),
          inArray(
            submission.formId,
            capped.map((f) => f.id),
          ),
          ne(submission.status, "spam"),
        ),
      )
      .groupBy(submission.formId);
    for (const r of rows) taken.set(r.id, r.n);
  }
  const shut = live.filter(
    (f) =>
      availability(f.schema as FormDefinition, {
        now,
        responses: taken.get(f.id) ?? 0,
        answeredBefore: false,
        locked: false,
      }) !== "open",
  );
  return new Set(shut.map((f) => f.id));
}

export async function getForm(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<FormRecord | null> {
  const [row] = await db
    .select({
      ...summary,
      draft: form.draftSchema,
      revision: form.draftRevision,
      publishedNumber: formVersion.number,
      upToDate: sql<boolean>`${formVersion.schema} = ${form.draftSchema}`,
      hasPassword: sql<boolean>`${form.passwordHash} is not null`,
    })
    .from(form)
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .leftJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)));
  if (!row) return null;
  const { publishedNumber, upToDate, ...rest } = row;
  return {
    ...rest,
    draft: row.draft as FormDefinition,
    published: publishedNumber === null ? null : { number: publishedNumber, upToDate },
  };
}

const SLUG_TRIES = 5;

/**
 * Creates a form in one of the workspace's projects. Its slug comes from the name, with
 * -2, -3 added when the project already has it; a create racing another for the same
 * slug tries again. A second waitlist in a project is refused by the database, so two tabs or
 * an AI app cannot make one either.
 */
export async function createForm(
  workspaceId: WorkspaceId,
  db: Db,
  input: { projectId: string; name: string; kind?: FormKind; draft: FormDefinition },
): Promise<CreateFormResult> {
  const [owner] = await db
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, input.projectId)));
  if (!owner) return { ok: false, error: "project_not_found" };
  const base = formSlug(input.name);
  for (let attempt = 0; attempt < SLUG_TRIES; attempt++) {
    const taken = await db
      .select({ slug: form.slug })
      .from(form)
      .where(
        and(
          eq(form.workspaceId, workspaceId),
          eq(form.projectId, input.projectId),
          or(eq(form.slug, base), like(form.slug, `${base}-%`)),
        ),
      );
    const id = uuidv7();
    try {
      await db.insert(form).values({
        id,
        workspaceId,
        projectId: input.projectId,
        kind: input.kind ?? "form",
        name: input.name,
        slug: freeSlug(base, new Set(taken.map((t) => t.slug))),
        draftSchema: input.draft,
      });
      return { ok: true, id };
    } catch (err) {
      if (isViolation(err, "23503", "form_project_fk")) {
        return { ok: false, error: "project_not_found" };
      }
      if (isViolation(err, "23505", "form_project_waitlist_unique")) {
        const [existing] = await db
          .select({ id: form.id })
          .from(form)
          .where(
            and(
              eq(form.workspaceId, workspaceId),
              eq(form.projectId, input.projectId),
              eq(form.kind, "waitlist"),
            ),
          );
        if (existing) return { ok: false, error: "waitlist_exists", id: existing.id };
        continue; // deleted in between: there is room for this one
      }
      if (!isViolation(err, "23505", "form_project_slug_unique")) throw err;
    }
  }
  throw new Error("Form not created after retries");
}

/**
 * Saves the builder's draft if `revision` is still the stored one, and returns the next
 * revision. A save from a stale tab is a conflict and changes nothing.
 */
export async function saveDraft(
  workspaceId: WorkspaceId,
  db: Db,
  input: { id: string; revision: number; name: string; draft: FormDefinition },
): Promise<SaveDraftResult> {
  const rows = await db
    .update(form)
    .set({
      name: input.name,
      draftSchema: input.draft,
      draftRevision: sql`${form.draftRevision} + 1`,
    })
    .where(
      and(
        eq(form.workspaceId, workspaceId),
        eq(form.id, input.id),
        eq(form.draftRevision, input.revision),
      ),
    )
    .returning({ revision: form.draftRevision });
  const [row] = rows;
  if (row) return { ok: true, revision: row.revision };
  const [exists] = await db
    .select({ id: form.id })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, input.id)));
  return { ok: false, error: exists ? "conflict" : "not_found" };
}

/**
 * Freezes the saved draft into the next version and makes it live, if `revision` is still
 * the saved one and the draft can be published. The form row is locked first, so two
 * publishes at once get numbers one after the other. Adds a form.snapshot job, which
 * copies the version to KV; the caller enqueues `jobId`. A draft that is the same as the
 * live version makes no new version (its job is added again, which is harmless).
 */
export async function publishForm(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  plan: PlanKey,
  input: { id: string; revision: number },
): Promise<PublishResult> {
  return db.transaction(async (tx): Promise<PublishResult> => {
    // Lock first, then read: a publish that waited for the lock must see the version the
    // other one just made. Read in the locking statement, a joined row would be stale.
    const locked = await lockForms(workspaceId, tx, eq(form.id, input.id));
    if (locked.length === 0) return { ok: false, error: "not_found" };
    const [row] = await tx
      .select({
        slug: form.slug,
        kind: form.kind,
        draft: form.draftSchema,
        revision: form.draftRevision,
        liveId: form.publishedVersionId,
        liveNumber: formVersion.number,
        live: formVersion.schema,
        upToDate: sql<boolean>`${formVersion.schema} = ${form.draftSchema}`,
      })
      .from(form)
      .leftJoin(
        formVersion,
        and(
          eq(formVersion.workspaceId, form.workspaceId),
          eq(formVersion.id, form.publishedVersionId),
        ),
      )
      .where(and(eq(form.workspaceId, workspaceId), eq(form.id, input.id)));
    if (!row) return { ok: false, error: "not_found" };
    if (row.revision !== input.revision) return { ok: false, error: "conflict" };
    const problems = publishProblems(
      row.draft,
      row.slug,
      plan,
      row.kind,
      row.live as FormDefinition | null,
    );
    if (problems.length === 0) {
      problems.push(
        ...(await missingPictures(workspaceId, tx, input.id, row.draft as FormDefinition)),
      );
    }
    if (problems.length > 0) return { ok: false, error: "invalid", problems };

    let versionId = row.liveId;
    let number = row.liveNumber;
    if (versionId === null || number === null || !row.upToDate) {
      const [last] = await tx
        .select({ n: max(formVersion.number) })
        .from(formVersion)
        .where(and(eq(formVersion.workspaceId, workspaceId), eq(formVersion.formId, input.id)));
      versionId = uuidv7();
      number = (last?.n ?? 0) + 1;
      await tx
        .insert(formVersion)
        .values({ id: versionId, workspaceId, formId: input.id, number, schema: row.draft });
      await tx
        .update(form)
        .set({ status: "published", publishedVersionId: versionId })
        .where(and(eq(form.workspaceId, workspaceId), eq(form.id, input.id)));
    }
    const { id: jobId } = await insertOutbox(workspaceId, tx, key, "form.snapshot", {
      formId: input.id,
    });
    return { ok: true, number, versionId, jobId };
  });
}

export const PICTURE_GONE = "This picture is missing. Upload it again.";

/**
 * Pictures the form shows (options, ending covers, share image, favicon; core
 * formPictures) that are not this form's own uploads: an id typed into a draft by hand, or
 * a picture of another form or workspace. A published form only ever shows pictures its
 * owner uploaded to it.
 */
async function missingPictures(
  workspaceId: WorkspaceId,
  tx: Tx,
  formId: string,
  def: FormDefinition,
): Promise<FormProblem[]> {
  const wanted = formPictures(def);
  if (wanted.length === 0) return [];
  const ids = wanted.map((w) => w.imageId).filter((id) => id !== "");
  const found = new Set(
    ids.length === 0
      ? []
      : (
          await tx
            .select({ id: upload.id })
            .from(upload)
            .where(
              and(
                eq(upload.workspaceId, workspaceId),
                eq(upload.formId, formId),
                eq(upload.purpose, "picture"),
                inArray(upload.id, ids),
              ),
            )
        ).map((r) => r.id),
  );
  return wanted
    .filter((w) => !found.has(w.imageId))
    .map((w) => ({ path: w.path, message: PICTURE_GONE }));
}

/**
 * Deletes the form, its versions and its uploads. Their KV copies and R2 files are removed
 * by jobs (`jobIds`; none when it was never published and has no files). The row is locked
 * before its versions are listed, so a publish running at the same time either finishes
 * first and is listed, or waits and then finds no form.
 */
export async function deleteForm(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  id: string,
): Promise<DeleteFormResult> {
  return db.transaction(async (tx): Promise<DeleteFormResult> => {
    const locked = await lockForms(workspaceId, tx, eq(form.id, id));
    if (locked.length === 0) return { ok: false, error: "not_found" };
    const jobIds = await queueFormCleanup(workspaceId, tx, key, locked);
    await tx.delete(form).where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)));
    return { ok: true, jobIds };
  });
}

/**
 * Locks the workspace's forms that match `where` (FOR UPDATE) and returns their ids. Used
 * before deleting forms, directly or through their project or workspace.
 */
export async function lockForms(
  workspaceId: WorkspaceId,
  tx: Tx,
  where: ReturnType<typeof eq>,
): Promise<string[]> {
  const rows = await tx
    .select({ id: form.id })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), where))
    .for("update");
  return rows.map((r) => r.id);
}

/** Every version of these forms. */
export async function versionIdsOf(
  workspaceId: WorkspaceId,
  tx: Tx,
  formIds: string[],
): Promise<string[]> {
  if (formIds.length === 0) return [];
  const rows = await tx
    .select({ id: formVersion.id })
    .from(formVersion)
    .where(and(eq(formVersion.workspaceId, workspaceId), inArray(formVersion.formId, formIds)));
  return rows.map((r) => r.id);
}

/**
 * Before locked forms are deleted: adds the jobs that remove what lives outside Postgres,
 * their versions' KV copies (snapshot.delete) and their stored files (files.delete), and
 * returns the jobs' ids. Called before the delete, while the versions and uploads that
 * cascade with the forms can still be listed.
 */
export async function queueFormCleanup(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  formIds: string[],
): Promise<string[]> {
  const ids: string[] = [];
  const versionIds = await versionIdsOf(workspaceId, tx, formIds);
  if (versionIds.length > 0) {
    const { id } = await insertOutbox(workspaceId, tx, key, "snapshot.delete", { versionIds });
    ids.push(id);
  }
  const files = await queueFilesDelete(workspaceId, tx, key, formIds);
  if (files) ids.push(files);
  // Analytics rows are not a foreign key of the form (schema/stats.ts): they go here, in
  // the same transaction. Analytics Engine's own points expire after three months.
  await deleteFormStats(workspaceId, tx, formIds);
  return ids;
}

// drizzle wraps the pg error; look through `cause` for Postgres's code and constraint.
function isViolation(err: unknown, code: string, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === code && pg.constraint === constraint) return true;
  }
  return false;
}

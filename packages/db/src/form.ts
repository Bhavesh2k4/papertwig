import { type FormDefinition, formSlug } from "@papertwig/core";
import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for forms (Phase 3 slice 4). Every function takes the workspace id
// first and scopes every statement by it, so a form or project id from another workspace
// reads as not found and changes nothing. Callers check drafts with core's FormDraft;
// this module stores what it is given.

export type FormSummary = {
  id: string;
  name: string;
  slug: string;
  status: "draft";
  projectId: string;
  projectName: string;
  projectSlug: string;
  questionCount: number;
  updatedAt: Date;
};

export type FormRecord = FormSummary & {
  kind: "form" | "waitlist";
  draft: FormDefinition;
  revision: number;
};

export type CreateFormResult = { ok: true; id: string } | { ok: false; error: "project_not_found" };
export type SaveDraftResult =
  | { ok: true; revision: number }
  | { ok: false; error: "not_found" | "conflict" };
export type DeleteFormResult = { ok: true } | { ok: false; error: "not_found" };

const summary = {
  id: form.id,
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

export async function getForm(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<FormRecord | null> {
  const [row] = await db
    .select({
      ...summary,
      kind: form.kind,
      draft: form.draftSchema,
      revision: form.draftRevision,
    })
    .from(form)
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)));
  return row ? { ...row, draft: row.draft as FormDefinition } : null;
}

const SLUG_TRIES = 5;

/**
 * Creates a form in one of the workspace's projects. Its slug comes from the name, with
 * -2, -3 added when the project already has it; a create racing another for the same
 * slug tries again.
 */
export async function createForm(
  workspaceId: WorkspaceId,
  db: Db,
  input: { projectId: string; name: string; draft: FormDefinition },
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
        name: input.name,
        slug: freeSlug(base, new Set(taken.map((t) => t.slug))),
        draftSchema: input.draft,
      });
      return { ok: true, id };
    } catch (err) {
      if (isViolation(err, "23503", "form_project_fk")) {
        return { ok: false, error: "project_not_found" };
      }
      if (!isViolation(err, "23505", "form_project_slug_unique")) throw err;
    }
  }
  throw new Error("No free form slug after retries");
}

function freeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const slug = `${base}-${n}`;
    if (!taken.has(slug)) return slug;
  }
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

export async function deleteForm(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<DeleteFormResult> {
  const rows = await db
    .delete(form)
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)))
    .returning({ id: form.id });
  return rows.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

// drizzle wraps the pg error; look through `cause` for Postgres's code and constraint.
function isViolation(err: unknown, code: string, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === code && pg.constraint === constraint) return true;
  }
  return false;
}

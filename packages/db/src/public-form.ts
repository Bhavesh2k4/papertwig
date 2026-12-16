import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project.ts";
import { form, formVersion } from "./schema/form.ts";
import { project } from "./schema/project.ts";

// Published forms, read by the pages Worker and the jobs Worker (Phase 3 slice 5). Not a
// tenant repository: a public page has no signed-in workspace. Its workspace comes from the
// resolved host (the project's globally unique slug) and the form found in that project,
// never from request input (AGENTS.md); every later read is scoped by that workspace.

export type LiveForm = {
  workspaceId: string;
  formId: string;
  name: string;
  versionId: string;
  number: number;
  /** Set when visitors must type a password first (builder refresh). Never sent to them. */
  passwordHash: string | null;
  /** Projects of the workspace made before this form's (core isLocked). */
  olderProjects: number;
};

/**
 * The live version of the form at `<projectSlug>`'s `/<formSlug>`, or null when there is
 * no such project, no such form, or the form was never published (the inner join on its
 * published version). One query: it is on every public page view.
 */
export async function findLiveForm(
  db: Db,
  projectSlug: string,
  formSlug: string,
): Promise<LiveForm | null> {
  const [row] = await db
    .select({
      workspaceId: form.workspaceId,
      formId: form.id,
      name: form.name,
      versionId: formVersion.id,
      number: formVersion.number,
      passwordHash: form.passwordHash,
      olderProjects,
    })
    .from(project)
    .innerJoin(
      form,
      and(
        eq(form.workspaceId, project.workspaceId),
        eq(form.projectId, project.id),
        eq(form.slug, formSlug),
      ),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(eq(project.slug, projectSlug));
  return row ?? null;
}

/** The definition of the version `findLiveForm` found: the pages Worker's KV fallback. */
export async function readLiveDefinition(db: Db, live: LiveForm): Promise<unknown> {
  const [row] = await db
    .select({ schema: formVersion.schema })
    .from(formVersion)
    .where(and(eq(formVersion.workspaceId, live.workspaceId), eq(formVersion.id, live.versionId)));
  return row?.schema ?? null;
}

/**
 * For the form.snapshot job: the form's live version, read with the form row locked
 * (FOR SHARE) inside the job's transaction. A delete of the form waits until the job has
 * written KV and committed, so its own snapshot.delete job runs after that write and the
 * copy cannot outlive the form. Null when the form is gone or not published.
 */
export async function readSnapshotSource(
  tx: Tx,
  workspaceId: string,
  formId: string,
): Promise<{ versionId: string; schema: unknown } | null> {
  const [row] = await tx
    .select({ versionId: formVersion.id, schema: formVersion.schema })
    .from(form)
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId)))
    .for("share", { of: form });
  return row ?? null;
}

import { and, eq, inArray } from "drizzle-orm";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { type InsertUploadResult, insertUpload } from "./public-upload.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for uploads (Phase 3 slice 6): what the dashboard does with files.
// Every function takes the workspace id first; an upload or form of another workspace
// reads as not found. Visitors' uploads go through public-upload.ts.

/**
 * Records a picture-choice image for one of the workspace's forms, within the workspace's
 * storage. A form of another workspace fails the composite foreign key: `form_not_found`.
 */
export async function addPicture(
  workspaceId: WorkspaceId,
  db: Db,
  input: { id: string; formId: string; name: string; size: number; contentType: string },
  storageBytes: number,
): Promise<InsertUploadResult> {
  return insertUpload(
    db,
    workspaceId,
    { ...input, purpose: "picture", questionId: null },
    storageBytes,
  );
}

/** For a short-lived link: the upload and the project whose pages host serves it. */
export async function findUploadForLink(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<{ id: string; projectSlug: string } | null> {
  const [row] = await db
    .select({ id: upload.id, projectSlug: project.slug })
    .from(upload)
    .innerJoin(form, and(eq(form.workspaceId, upload.workspaceId), eq(form.id, upload.formId)))
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(and(eq(upload.workspaceId, workspaceId), eq(upload.id, id)));
  return row ?? null;
}

/**
 * Before forms are deleted (their rows cascade): adds a files.delete job for those that
 * have stored files, and returns its id, or null when none do. The forms must already be
 * locked (form.ts lockForms), so no upload can be recorded for them meanwhile.
 */
export async function queueFilesDelete(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  formIds: string[],
): Promise<string | null> {
  if (formIds.length === 0) return null;
  const rows = await tx
    .selectDistinct({ formId: upload.formId })
    .from(upload)
    .where(and(eq(upload.workspaceId, workspaceId), inArray(upload.formId, formIds)));
  if (rows.length === 0) return null;
  const { id } = await insertOutbox(workspaceId, tx, key, "files.delete", {
    formIds: rows.map((r) => r.formId),
  });
  return id;
}

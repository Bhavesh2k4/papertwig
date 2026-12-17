import { and, asc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf, lockAccount } from "./account.ts";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { upload } from "./schema/upload.ts";

// Uploads as the pages and jobs Workers see them (Phase 3 slice 6). Not a tenant
// repository: a visitor has no signed-in workspace. The workspace comes from the live form
// the host and path resolve to (public-form.ts), or from the upload row the host's
// project owns, never from request input (AGENTS.md). The dashboard's side is upload.ts.

/** A new upload's id, made before its file is stored so the R2 key can name it. */
export function newUploadId(): string {
  return uuidv7();
}

export type NewUpload = {
  id: string;
  formId: string;
  purpose: "answer" | "picture";
  questionId: string | null;
  name: string;
  size: number;
  contentType: string;
};

export type InsertUploadResult =
  | { ok: true }
  | { ok: false; error: "over_storage" | "form_not_found" };

/**
 * Records an upload if the account's stored files (all of the owner's workspaces; Phase 6b
 * slice 1) plus this one stay within `storageBytes`. A per-account advisory lock makes
 * uploads arriving together take turns, so two of them cannot both fit in the last space. A form deleted meanwhile is
 * `form_not_found` (its foreign key). Exported for upload.ts; callers pass the workspace
 * from the resolved form or from the session.
 */
export async function insertUpload(
  db: Db,
  workspaceId: string,
  row: NewUpload,
  storageBytes: number,
): Promise<InsertUploadResult> {
  try {
    return await db.transaction(async (tx): Promise<InsertUploadResult> => {
      await lockAccount(tx, workspaceId, "upload-storage");
      const [used] = await tx
        .select({ bytes: sql<string>`coalesce(sum(${upload.size}), 0)` })
        .from(upload)
        .where(inAccountOf(upload.workspaceId, workspaceId));
      if (Number(used?.bytes ?? 0) + row.size > storageBytes) {
        return { ok: false, error: "over_storage" };
      }
      await tx.insert(upload).values({ ...row, workspaceId });
      return { ok: true };
    });
  } catch (err) {
    if (isViolation(err, "23503", "upload_form_fk")) return { ok: false, error: "form_not_found" };
    throw err;
  }
}

/** The file at `uploadId`, if it belongs to a form in the host's project. */
export type ServedFile = {
  id: string;
  workspaceId: string;
  formId: string;
  purpose: "answer" | "picture";
  name: string;
  contentType: string;
  size: number;
};

export async function findServedFile(
  db: Db,
  projectSlug: string,
  uploadId: string,
): Promise<ServedFile | null> {
  const [row] = await db
    .select({
      id: upload.id,
      workspaceId: upload.workspaceId,
      formId: upload.formId,
      purpose: upload.purpose,
      name: upload.name,
      contentType: upload.contentType,
      size: upload.size,
    })
    .from(upload)
    .innerJoin(form, and(eq(form.workspaceId, upload.workspaceId), eq(form.id, upload.formId)))
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(and(eq(upload.id, uploadId), eq(project.slug, projectSlug)));
  return row ?? null;
}

export type SweptUpload = { id: string; workspaceId: string; formId: string };

/**
 * For the jobs Worker: deletes up to `limit` answer files never attached to a response and
 * older than `olderThanMs`, oldest first. The rows are deleted first and `removeFiles`
 * deletes their R2 objects before the transaction commits, so a failure keeps the rows for
 * the next sweep, and a response attaching one of them waits and then finds it gone.
 * Rows another sweep holds are skipped. Returns the uploads removed.
 */
export async function sweepUnattachedUploads(
  db: Db,
  olderThanMs: number,
  limit: number,
  removeFiles: (rows: SweptUpload[]) => Promise<void>,
): Promise<SweptUpload[]> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: upload.id })
      .from(upload)
      .where(
        and(
          eq(upload.purpose, "answer"),
          isNull(upload.submissionId),
          lt(upload.createdAt, sql`now() - make_interval(secs => ${olderThanMs / 1000})`),
        ),
      )
      .orderBy(asc(upload.createdAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    const rows = await tx
      .delete(upload)
      .where(
        and(
          inArray(
            upload.id,
            due.map((d) => d.id),
          ),
          isNull(upload.submissionId),
        ),
      )
      .returning({ id: upload.id, workspaceId: upload.workspaceId, formId: upload.formId });
    await removeFiles(rows);
    return rows;
  });
}

// drizzle wraps the pg error; look through `cause` for Postgres's code and constraint.
function isViolation(err: unknown, code: string, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === code && pg.constraint === constraint) return true;
  }
  return false;
}

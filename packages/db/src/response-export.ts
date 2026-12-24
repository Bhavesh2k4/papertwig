import type { FormDefinition } from "@papertwig/core";
import type { ExportResponse } from "@papertwig/core/response-export";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the responses export (Phase 5 slice 3). Every statement is scoped
// by the workspace and the form, so another workspace's form reads as not found. Only the
// Inbox is exported: spam is the owner's to look at first, and responses past the plan's
// cap stay hidden (PRODUCT.md).

export type ResponseExportForm = {
  id: string;
  slug: string;
  /** The live version, then the other versions Inbox responses used, newest first. */
  versions: FormDefinition[];
};

/**
 * Where a batch ends: the last response's time, as Postgres prints it (microseconds; a JS
 * Date keeps only milliseconds and would repeat rows), and its id.
 */
export type ExportCursor = { createdAt: string; id: string };

const inbox = (workspaceId: WorkspaceId, formId: string) =>
  and(
    eq(submission.workspaceId, workspaceId),
    eq(submission.formId, formId),
    eq(submission.status, "accepted"),
  );

/** The form being exported and its versions, or null when it is not the workspace's. */
export async function findResponseExport(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
): Promise<ResponseExportForm | null> {
  const [found] = await db
    .select({ id: form.id, slug: form.slug, live: form.publishedVersionId })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId)));
  if (!found) return null;
  const used = db
    .selectDistinct({ id: submission.versionId })
    .from(submission)
    .where(inbox(workspaceId, found.id));
  const versions = await db
    .select({ id: formVersion.id, schema: formVersion.schema })
    .from(formVersion)
    .where(
      and(
        eq(formVersion.workspaceId, workspaceId),
        eq(formVersion.formId, found.id),
        found.live
          ? sql`(${formVersion.id} = ${found.live} or ${formVersion.id} in ${used})`
          : inArray(formVersion.id, used),
      ),
    )
    .orderBy(desc(formVersion.number));
  const live = versions.filter((v) => v.id === found.live);
  const others = versions.filter((v) => v.id !== found.live);
  return {
    id: found.id,
    slug: found.slug,
    versions: [...live, ...others].map((v) => v.schema as FormDefinition),
  };
}

/**
 * Up to `limit` Inbox responses after `after` (null to start), oldest first, with the
 * names of their files. `next` is the cursor for the following batch, or null after the
 * last. A response deleted meanwhile is skipped; one arriving meanwhile may be included.
 */
export async function readResponseExportBatch(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  after: ExportCursor | null,
  limit: number,
): Promise<{ responses: ExportResponse[]; next: ExportCursor | null }> {
  const rows = await db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      cursor: sql<string>`${submission.createdAt}::text`,
      answers: submission.answers,
      hidden: submission.hidden,
      variables: submission.variables,
    })
    .from(submission)
    .where(
      and(
        inbox(workspaceId, formId),
        after
          ? sql`(${submission.createdAt}, ${submission.id}) > (${after.createdAt}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(asc(submission.createdAt), asc(submission.id))
    .limit(limit + 1);
  const batch = rows.slice(0, limit);

  const ids = batch.map((r) => r.id);
  const files =
    ids.length === 0
      ? []
      : await db
          .select({ id: upload.id, name: upload.name, submissionId: upload.submissionId })
          .from(upload)
          .where(
            and(
              eq(upload.workspaceId, workspaceId),
              isNotNull(upload.submissionId),
              inArray(upload.submissionId, ids),
              eq(upload.formId, formId),
            ),
          );
  const filesOf = new Map<string, Map<string, string>>();
  for (const f of files) {
    if (!f.submissionId) continue;
    const mine = filesOf.get(f.submissionId) ?? new Map<string, string>();
    mine.set(f.id, f.name);
    filesOf.set(f.submissionId, mine);
  }

  const last = batch.at(-1);
  return {
    responses: batch.map((r) => ({
      id: r.id,
      createdAt: r.createdAt,
      answers: r.answers as Record<string, unknown>,
      hidden: r.hidden as Record<string, unknown>,
      variables: r.variables as Record<string, unknown>,
      files: filesOf.get(r.id) ?? new Map(),
    })),
    next: rows.length > limit && last ? { createdAt: last.cursor, id: last.id } : null,
  };
}

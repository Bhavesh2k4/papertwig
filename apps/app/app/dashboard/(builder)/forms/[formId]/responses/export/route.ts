import { canManageWorkspace, FormId } from "@papertwig/core";
import { EXPORT_BATCH_SIZE, exportFileName } from "@papertwig/core/csv";
import { exportColumns, exportHeader, exportRow } from "@papertwig/core/response-export";
import {
  type ExportCursor,
  findResponseExport,
  readResponseExportBatch,
} from "@papertwig/db/response-export";
import { csvDownload } from "@/lib/csv-download.ts";
import { withWorkspace } from "@/lib/server.ts";

// A form's Inbox as CSV (Phase 5 slice 3), oldest first, streamed in batches. A GET, like
// the other exports: another site can start the download but only into the signed-in
// person's own browser, and cannot read it. The workspace comes from the session; another
// workspace's form is a 404.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ formId: string }> },
): Promise<Response> {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  return withWorkspace(async ({ db, workspace }) => {
    // Exports are the owner's (core canManageWorkspace).
    if (!canManageWorkspace(workspace.role)) return new Response("Forbidden", { status: 403 });
    const found = await findResponseExport(workspace.id, db, parsed.data);
    if (!found) return new Response("Not found", { status: 404 });
    const columns = exportColumns(found.versions);
    let after: ExportCursor | null = null;
    return csvDownload({
      fileName: exportFileName("responses", found.slug, new Date()),
      header: exportHeader(columns),
      event: "responses",
      formId: found.id,
      batch: async (streamDb) => {
        const b = await readResponseExportBatch(
          workspace.id,
          streamDb,
          found.id,
          after,
          EXPORT_BATCH_SIZE,
        );
        after = b.next;
        return { rows: b.responses.map((r) => exportRow(columns, r)), last: b.next === null };
      },
    });
  });
}

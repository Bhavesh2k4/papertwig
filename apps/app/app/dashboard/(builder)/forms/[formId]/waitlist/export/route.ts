import { canManageWorkspace, FormId } from "@papertwig/core";
import { EXPORT_BATCH_SIZE, exportFileName } from "@papertwig/core/csv";
import { waitlistTable } from "@papertwig/core/waitlist-owner";
import { findWaitlistExport, readWaitlistExportBatch } from "@papertwig/db/waitlist-owner";
import { csvDownload } from "@/lib/csv-download.ts";
import { withWorkspace } from "@/lib/server.ts";

// A waitlist as CSV (Phase 4 slice 6), streamed in joining order (Phase 5 slice 3). A GET,
// like the workspace export: another site can start the download but only into the
// signed-in person's own browser, and cannot read it. The workspace comes from the
// session; a form id of another workspace, or of a plain form, is a 404.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ formId: string }> },
): Promise<Response> {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  return withWorkspace(async ({ db, workspace }) => {
    // Exports are the owner's (core canManageWorkspace).
    if (!canManageWorkspace(workspace.role)) return new Response("Forbidden", { status: 403 });
    const found = await findWaitlistExport(workspace.id, db, parsed.data);
    if (!found) return new Response("Not found", { status: 404 });
    const table = waitlistTable(found.definition);
    let after = 0;
    return csvDownload({
      fileName: exportFileName("waitlist", found.slug, new Date()),
      header: table.header,
      event: "waitlist",
      formId: found.id,
      batch: async (streamDb) => {
        const b = await readWaitlistExportBatch(
          workspace.id,
          streamDb,
          found.id,
          after,
          EXPORT_BATCH_SIZE,
        );
        after = b.next ?? after;
        return { rows: b.entries.map(table.row), last: b.next === null };
      },
    });
  });
}

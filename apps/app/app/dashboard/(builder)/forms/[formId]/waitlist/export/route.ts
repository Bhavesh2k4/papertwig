import { FormId } from "@papertwig/core";
import { waitlistCsv, waitlistFileName } from "@papertwig/core/waitlist-owner";
import { readWaitlistExport } from "@papertwig/db/waitlist-owner";
import { log } from "@papertwig/platform/log";
import { withWorkspace } from "@/lib/server.ts";

// A waitlist as CSV (Phase 4 slice 6). A GET, like the workspace export: another site can
// start the download but only into the signed-in person's own browser, and cannot read
// it. The workspace comes from the session; a form id of another workspace, or of a plain
// form, is a 404. no-store keeps the emails out of caches. Logs carry counts only.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ formId: string }> },
): Promise<Response> {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  return withWorkspace(async ({ db, workspace }) => {
    const out = await readWaitlistExport(workspace.id, db, parsed.data);
    if (!out) return new Response("Not found", { status: 404 });
    const now = new Date();
    log.info("waitlist.exported", { formId: out.form.id, count: out.entries.length });
    return new Response(waitlistCsv(out.entries, out.form.definition), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${waitlistFileName(out.form.slug, now)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  });
}

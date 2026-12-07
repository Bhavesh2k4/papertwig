import {
  buildExport,
  canManageWorkspace,
  ExportQuery,
  exportCsv,
  exportFileName,
} from "@papertwig/core";
import { readWorkspaceExport } from "@papertwig/db/workspace-data";
import { log } from "@papertwig/platform/log";
import { withWorkspace } from "@/lib/server.ts";

// Workspace export: ?format=json (everything) or ?format=csv&table=members|projects|usage.
// A GET, so a link from another site can start a download, but only into the signed-in
// person's own browser: the other site cannot read it. no-store keeps it out of caches.
// The workspace comes from the session, never from the query.
export async function GET(request: Request): Promise<Response> {
  const parsed = ExportQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return new Response("Not found", { status: 404 });
  const query = parsed.data;

  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return new Response("Forbidden", { status: 403 });
    const records = await readWorkspaceExport(workspace.id, db);
    if (!records) return new Response("Not found", { status: 404 });
    const now = new Date();
    const data = buildExport(records, workspace.plan, now);
    const json = query.format === "json";
    log.info("workspace.exported", { workspaceId: workspace.id, format: query.format });
    return new Response(json ? JSON.stringify(data, null, 2) : exportCsv(data, query.table), {
      headers: {
        "content-type": json ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFileName(query, now)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  });
}

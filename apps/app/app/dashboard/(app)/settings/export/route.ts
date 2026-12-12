import { buildExport, canManageWorkspace, exportFileName } from "@papertwig/core";
import { readWorkspaceExport } from "@papertwig/db/workspace-data";
import { log } from "@papertwig/platform/log";
import { pagesSite, withWorkspace } from "@/lib/server.ts";

// Workspace export: everything as one JSON file (owner: JSON only). A GET, so a link from
// another site can start a download, but only into the signed-in person's own browser:
// the other site cannot read it. no-store keeps it out of caches. The workspace comes from
// the session; the request carries nothing else.
export async function GET(): Promise<Response> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return new Response("Forbidden", { status: 403 });
    const records = await readWorkspaceExport(workspace.id, db);
    if (!records) return new Response("Not found", { status: 404 });
    const now = new Date();
    const data = buildExport(records, workspace.plan, now, pagesSite());
    log.info("workspace.exported", { workspaceId: workspace.id });
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="${exportFileName(now)}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  });
}

import { findLiveForm, readLiveDefinition } from "@papertwig/db/public-form";
import { insertUpload, newUploadId } from "@papertwig/db/public-upload";
import { workspacePlan } from "@papertwig/db/workspace";
import { deleteFiles, fileKey, putFile } from "@papertwig/platform/files";
import { readSnapshot } from "@papertwig/platform/snapshots";
import { loadLiveForm } from "@/lib/live-form.ts";
import { allowUpload, pagesSite, snapshots, uploads, withPagesDb } from "@/lib/server.ts";
import { handleUpload } from "@/lib/upload.ts";

// POST /uploads?form=<slug>&question=<id>: a visitor's file for a live form's file or
// signature question (Phase 3 slice 6). Checks and order in lib/upload.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  const host = request.headers.get("host");
  return withPagesDb((db) =>
    handleUpload(request, {
      site,
      allow: allowUpload,
      // The same loader as the form's page: Postgres says which version is live.
      findLive: (_project, form) =>
        loadLiveForm(site, host, form, {
          findLive: (p, f) => findLiveForm(db, p, f),
          readFromKv: (versionId) => readSnapshot(snapshots(), versionId),
          readFromDb: (live) => readLiveDefinition(db, live),
        }),
      plan: (workspaceId) => workspacePlan(db, workspaceId),
      newId: newUploadId,
      put: (t, id, bytes, type) =>
        putFile(uploads(), fileKey(t.workspaceId, t.formId, id), bytes, type),
      remove: (t, id) => deleteFiles(uploads(), [fileKey(t.workspaceId, t.formId, id)]),
      insert: (workspaceId, row, storageBytes) => insertUpload(db, workspaceId, row, storageBytes),
    }),
  );
}

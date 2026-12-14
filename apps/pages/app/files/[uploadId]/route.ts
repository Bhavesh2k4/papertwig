import { checkFileLink } from "@papertwig/core/file-link";
import { findServedFile } from "@papertwig/db/public-upload";
import { fileKey, getFile } from "@papertwig/platform/files";
import { handleFile } from "@/lib/files.ts";
import { appOrigin, fileLinkKey, pagesSite, uploads, withPagesDb } from "@/lib/server.ts";

// GET /files/<upload id>: a picture-choice image, or a visitor's file with a signed link
// from the dashboard (Phase 3 slice 6). Checks and headers in lib/files.ts.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ uploadId: string }> },
): Promise<Response> {
  const { uploadId } = await params;
  return withPagesDb((db) =>
    handleFile(request, uploadId, {
      site: pagesSite(),
      appOrigin: appOrigin(),
      find: (project, id) => findServedFile(db, project, id),
      checkLink: async (id, query) => checkFileLink(await fileLinkKey(), id, query, new Date()),
      get: (f) => getFile(uploads(), fileKey(f.workspaceId, f.formId, f.id)),
    }),
  );
}

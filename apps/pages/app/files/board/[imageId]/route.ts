import { findBoardImage } from "@papertwig/db/public-board";
import { avatarKey, getFile } from "@papertwig/platform/files";
import { handleCollectLogo } from "@/lib/files.ts";
import { appOrigin, pagesSite, uploads, withPagesDb } from "@/lib/server.ts";

// GET /files/board/<image id>: the logo or a banner's picture on the project's feedback board
// (Phase 10). Checks and headers in lib/files.ts, as for the testimonial page's logo.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ imageId: string }> },
): Promise<Response> {
  const { imageId } = await params;
  return withPagesDb((db) =>
    handleCollectLogo(request, imageId, {
      site: pagesSite(),
      appOrigin: appOrigin(),
      find: (project, id) => findBoardImage(db, project, id),
      get: (ws, project, id) => getFile(uploads(), avatarKey(ws, project, id)),
    }),
  );
}

import { findCollectLogo } from "@papertwig/db/public-testimonial";
import { avatarKey, getFile } from "@papertwig/platform/files";
import { handleCollectLogo } from "@/lib/files.ts";
import { appOrigin, pagesSite, uploads, withPagesDb } from "@/lib/server.ts";

// GET /files/logo/<logo id>: the logo of the project's testimonial page (Phase 10). Checks
// and headers in lib/files.ts.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ logoId: string }> },
): Promise<Response> {
  const { logoId } = await params;
  return withPagesDb((db) =>
    handleCollectLogo(request, logoId, {
      site: pagesSite(),
      appOrigin: appOrigin(),
      find: (project, id) => findCollectLogo(db, project, id),
      get: (ws, project, id) => getFile(uploads(), avatarKey(ws, project, id)),
    }),
  );
}

import { findPublicAvatar } from "@papertwig/db/public-testimonial";
import { avatarKey, getFile } from "@papertwig/platform/files";
import { handlePublicAvatar } from "@/lib/files.ts";
import { pagesSite, uploads, withPagesDb } from "@/lib/server.ts";

// GET /files/testimonial/<testimonial id>: an approved testimonial's photo, as its walls
// show it (Phase 8 slice 7). Public, cached for an hour. Checks and headers in lib/files.ts.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ testimonialId: string }> },
): Promise<Response> {
  const { testimonialId } = await params;
  return withPagesDb((db) =>
    handlePublicAvatar(request, testimonialId, {
      site: pagesSite(),
      find: (project, id) => findPublicAvatar(db, project, id),
      get: (a) => getFile(uploads(), avatarKey(a.workspaceId, a.projectId, a.id)),
    }),
  );
}

import { checkFileLink } from "@papertwig/core/file-link";
import { findServedAvatar } from "@papertwig/db/public-testimonial";
import { avatarKey, getFile } from "@papertwig/platform/files";
import { handleAvatar } from "@/lib/files.ts";
import { fileLinkKey, pagesSite, uploads, withPagesDb } from "@/lib/server.ts";

// GET /files/avatar/<testimonial id>: a testimonial's avatar, with a signed link from the
// dashboard (Phase 8 slice 1). Checks and headers in lib/files.ts.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ testimonialId: string }> },
): Promise<Response> {
  const { testimonialId } = await params;
  return withPagesDb((db) =>
    handleAvatar(request, testimonialId, {
      site: pagesSite(),
      find: (project, id) => findServedAvatar(db, project, id),
      checkLink: async (id, query) => checkFileLink(await fileLinkKey(), id, query, new Date()),
      get: (a) => getFile(uploads(), avatarKey(a.workspaceId, a.projectId, a.id)),
    }),
  );
}

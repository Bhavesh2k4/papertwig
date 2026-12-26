import { BOARD_PAGE_ERRORS } from "@papertwig/core/board-page";
import { keepBoardImage } from "@papertwig/db/board-page";
import { newTestimonialId } from "@papertwig/db/public-testimonial";
import { avatarKey, deleteFiles, putFile } from "@papertwig/platform/files";
import { z } from "zod";
import { handleSetCollectLogo } from "@/lib/collect-logo.ts";
import { appOrigin, uploads, withWorkspace } from "@/lib/server.ts";

// POST /api/projects/<project id>/feedback/image: a logo or a banner's picture for the
// feedback board's page (Phase 10), checked as the testimonial page's logo is. It authorises
// itself: the workspace comes from this request's session, and a project of another workspace
// is not found. Visitors see it once the page that uses it is saved (saveBoardPageAction). The
// file sits with the project's testimonials' photos, so deleting the project deletes it.
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const projectId = z.uuid().safeParse((await params).projectId);
  if (!projectId.success) {
    return Response.json({ ok: false, message: BOARD_PAGE_ERRORS.notFound }, { status: 404 });
  }
  return withWorkspace(({ db, workspace }) => {
    const key = (id: string) => avatarKey(workspace.id, projectId.data, id);
    return handleSetCollectLogo(request, {
      origin: appOrigin(),
      plan: workspace.plan,
      errors: BOARD_PAGE_ERRORS,
      newId: newTestimonialId,
      put: (id, file) => putFile(uploads(), key(id), file.bytes, file.contentType),
      remove: (id) => deleteFiles(uploads(), [key(id)]),
      save: async (image) => {
        if (!image) return { ok: false };
        const kept = await keepBoardImage(workspace.id, db, projectId.data, image);
        if (!kept.ok) return kept;
        if (kept.unused.length > 0) await deleteFiles(uploads(), kept.unused.map(key));
        return { ok: true, old: null };
      },
    });
  });
}

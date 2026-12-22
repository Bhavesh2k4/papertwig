import { ADD_TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { newTestimonialId } from "@papertwig/db/public-testimonial";
import { addTestimonials } from "@papertwig/db/testimonial";
import { avatarKey, deleteFiles, putFile } from "@papertwig/platform/files";
import { z } from "zod";
import { appOrigin, uploads, withWorkspace } from "@/lib/server.ts";
import { handleAddTestimonial } from "@/lib/testimonial-add.ts";

// POST /api/projects/<project id>/testimonials: the owner or a member adds a testimonial by
// hand, with an optional photo (Phase 8 slice 2; checks in lib/testimonial-add.ts). It
// authorises itself: the workspace and user come from this request's session, and a project
// of another workspace is not found.
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const projectId = z.uuid().safeParse((await params).projectId);
  if (!projectId.success) {
    return Response.json({ ok: false, message: ADD_TESTIMONIAL_ERRORS.notFound }, { status: 404 });
  }
  return withWorkspace(({ db, workspace, userId }) => {
    const key = (id: string) => avatarKey(workspace.id, projectId.data, id);
    return handleAddTestimonial(request, {
      origin: appOrigin(),
      newId: newTestimonialId,
      putAvatar: (id, avatar) => putFile(uploads(), key(id), avatar.bytes, avatar.contentType),
      removeAvatar: (id) => deleteFiles(uploads(), [key(id)]),
      add: (rows, by) => addTestimonials(workspace.id, db, projectId.data, rows, { ...by, userId }),
    });
  });
}

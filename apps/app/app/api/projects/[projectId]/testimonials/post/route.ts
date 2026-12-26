import { ADD_TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { newTestimonialId } from "@papertwig/db/public-testimonial";
import { addSocialPost } from "@papertwig/db/testimonial-post";
import { avatarKey, deleteFiles, putFile } from "@papertwig/platform/files";
import { z } from "zod";
import { appOrigin, uploads, withWorkspace } from "@/lib/server.ts";
import { handleAddPost } from "@/lib/testimonial-add.ts";

// POST /api/projects/<project id>/testimonials/post: the owner or a member adds a social
// post, with an optional photo (Phase 8 slice 6; checks in lib/testimonial-add.ts). It
// authorises itself, as the add by hand: the workspace and user come from this request's
// session, and a project of another workspace is not found. A Bluesky post is read from
// Bluesky's public API; no other link is requested.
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
    return handleAddPost(request, {
      origin: appOrigin(),
      newId: newTestimonialId,
      now: () => new Date(),
      fetch: (url, init) => fetch(url, init),
      putAvatar: (id, avatar) => putFile(uploads(), key(id), avatar.bytes, avatar.contentType),
      removeAvatar: (id) => deleteFiles(uploads(), [key(id)]),
      add: (post, submitKey) =>
        addSocialPost(workspace.id, db, projectId.data, post, { key: submitKey, userId }),
    });
  });
}

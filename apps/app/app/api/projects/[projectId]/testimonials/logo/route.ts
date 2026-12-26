import { COLLECT_ERRORS } from "@papertwig/core/testimonial-collect";
import { newTestimonialId } from "@papertwig/db/public-testimonial";
import { setCollectLogo } from "@papertwig/db/testimonial-collect";
import { avatarKey, deleteFiles, putFile } from "@papertwig/platform/files";
import { z } from "zod";
import {
  type CollectLogoDeps,
  handleRemoveCollectLogo,
  handleSetCollectLogo,
} from "@/lib/collect-logo.ts";
import { appOrigin, uploads, withWorkspace } from "@/lib/server.ts";

// POST and DELETE /api/projects/<project id>/testimonials/logo: the logo on the page where
// customers leave a testimonial (Phase 10; checks in lib/collect-logo.ts). It authorises
// itself: the workspace comes from this request's session, and a project of another
// workspace is not found. The file sits with the project's testimonials' photos, so
// deleting the project deletes it.
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ projectId: string }> };

async function withDeps(
  { params }: Context,
  handle: (deps: CollectLogoDeps) => Promise<Response>,
): Promise<Response> {
  const projectId = z.uuid().safeParse((await params).projectId);
  if (!projectId.success) {
    return Response.json({ ok: false, message: COLLECT_ERRORS.notFound }, { status: 404 });
  }
  return withWorkspace(({ db, workspace }) => {
    const key = (id: string) => avatarKey(workspace.id, projectId.data, id);
    return handle({
      origin: appOrigin(),
      plan: workspace.plan,
      newId: newTestimonialId,
      put: (id, file) => putFile(uploads(), key(id), file.bytes, file.contentType),
      remove: (id) => deleteFiles(uploads(), [key(id)]),
      save: (logo) => setCollectLogo(workspace.id, db, projectId.data, logo),
    });
  });
}

export async function POST(request: Request, context: Context): Promise<Response> {
  return withDeps(context, (deps) => handleSetCollectLogo(request, deps));
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  return withDeps(context, (deps) => handleRemoveCollectLogo(request, deps));
}

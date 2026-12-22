import { ADD_TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { newTestimonialId } from "@papertwig/db/public-testimonial";
import { addTestimonials } from "@papertwig/db/testimonial";
import { z } from "zod";
import { appOrigin, withWorkspace } from "@/lib/server.ts";
import { handleImportTestimonials } from "@/lib/testimonial-add.ts";

// POST /api/projects/<project id>/testimonials/import: the owner or a member imports a CSV
// of testimonials, all or none (Phase 8 slice 2; checks in lib/testimonial-add.ts, the file
// in core testimonial-import.ts). It authorises itself: the workspace and user come from
// this request's session, and a project of another workspace is not found.
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
): Promise<Response> {
  const projectId = z.uuid().safeParse((await params).projectId);
  if (!projectId.success) {
    return Response.json({ ok: false, message: ADD_TESTIMONIAL_ERRORS.notFound }, { status: 404 });
  }
  return withWorkspace(({ db, workspace, userId }) =>
    handleImportTestimonials(request, {
      origin: appOrigin(),
      newId: newTestimonialId,
      add: (rows, by) => addTestimonials(workspace.id, db, projectId.data, rows, { ...by, userId }),
    }),
  );
}

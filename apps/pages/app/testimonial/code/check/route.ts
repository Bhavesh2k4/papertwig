import { checkEmailCode } from "@papertwig/db/email-code";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import { allowSubmit, pagesSite, withPagesDb } from "@/lib/server.ts";
import { handleCheckTestimonialCode } from "@/lib/testimonial-code.ts";

// POST /testimonial/code/check: takes a guess at the code (lib/testimonial-code.ts).
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleCheckTestimonialCode(request, {
      site,
      allow: allowSubmit,
      find: (slug) => collectionOfSlug(db, slug),
      check: ({ workspaceId, projectId }, guess) =>
        checkEmailCode(db, workspaceId, { place: { projectId }, ...guess }),
      now: () => new Date(),
    }),
  );
}

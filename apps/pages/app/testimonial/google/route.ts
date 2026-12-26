import { keepProvedEmail } from "@papertwig/db/email-code";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import { allowSubmit, outboxKey, pagesSite, withPagesDb } from "@/lib/server.ts";
import { handleTestimonialGoogle } from "@/lib/testimonial-code.ts";

// POST /testimonial/google: the email Google proved (lib/testimonial-code.ts).
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleTestimonialGoogle(request, {
      site,
      allow: allowSubmit,
      key: outboxKey,
      find: (slug) => collectionOfSlug(db, slug),
      keep: ({ workspaceId, projectId }, email, now) =>
        keepProvedEmail(db, workspaceId, { place: { projectId }, email, now }),
      now: () => new Date(),
    }),
  );
}

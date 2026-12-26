import { verifyTurnstile } from "@papertwig/core/turnstile";
import { sendEmailCode } from "@papertwig/db/email-code";
import { collectionOfSlug } from "@papertwig/db/public-testimonial";
import {
  allowSubmit,
  enqueue,
  outboxKey,
  pagesSite,
  turnstileSecret,
  withPagesDb,
} from "@/lib/server.ts";
import { handleSendTestimonialCode } from "@/lib/testimonial-code.ts";

// POST /testimonial/code: emails a customer the code that proves the email they paid with is
// theirs. Checks and order in lib/testimonial-code.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  const secret = turnstileSecret();
  return withPagesDb((db) =>
    handleSendTestimonialCode(request, {
      site,
      allow: allowSubmit,
      find: (slug) => collectionOfSlug(db, slug),
      verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
      send: async ({ workspaceId, projectId, projectName: name }, email, now) =>
        sendEmailCode(db, workspaceId, {
          place: { projectId },
          name,
          email,
          key: await outboxKey(),
          now,
        }),
      enqueue,
      now: () => new Date(),
    }),
  );
}

import { verifyTurnstile } from "@papertwig/core/turnstile";
import { submitIdea } from "@papertwig/db/public-board";
import { handleIdeaSubmit } from "@/lib/idea-submit.ts";
import {
  allowSubmit,
  enqueue,
  outboxKey,
  pagesSite,
  turnstileSecret,
  withPagesDb,
} from "@/lib/server.ts";

// POST /feedback/submit: a visitor's idea for the project's board (Phase 7 slice 1a).
// Checks and order in lib/idea-submit.ts. The database opens only for the store.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const secret = turnstileSecret();
  return handleIdeaSubmit(request, {
    site: pagesSite(),
    allow: allowSubmit,
    verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
    store: async (projectSlug, idea) => {
      const key = await outboxKey();
      return withPagesDb((db) => submitIdea(db, key, projectSlug, idea));
    },
    enqueue,
  });
}

import { verifyTurnstile } from "@papertwig/core/turnstile";
import { commentAsKnown, commentByEmail } from "@papertwig/db/public-comment";
import { handleComment } from "@/lib/comment.ts";
import {
  allowSubmit,
  enqueue,
  enqueueRebuild,
  outboxKey,
  pagesSite,
  turnstileSecret,
  voterKey,
  withPagesDb,
} from "@/lib/server.ts";

// POST /feedback/comment: a comment on an idea (Phase 7 slice 4). Checks and order in
// lib/comment.ts. Comments share the submit rate limit, keyed apart. The database opens
// only for the store.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const secret = turnstileSecret();
  return handleComment(request, {
    site: pagesSite(),
    allow: allowSubmit,
    verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
    voterKey,
    asKnown: async (input) => {
      const key = await outboxKey();
      return withPagesDb((db) => commentAsKnown(db, key, input));
    },
    byEmail: async (input) => {
      const key = await outboxKey();
      return withPagesDb((db) => commentByEmail(db, key, { ...input, now: new Date() }));
    },
    enqueue,
    rebuild: enqueueRebuild,
  });
}

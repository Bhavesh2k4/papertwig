import { verifyTurnstile } from "@papertwig/core/turnstile";
import { voteAsKnown, voteByEmail } from "@papertwig/db/public-vote";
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
import { handleVote } from "@/lib/vote.ts";

// POST /feedback/vote: a vote on an idea, or taking it back (Phase 7 slice 1b). Checks and
// order in lib/vote.ts. Votes share the submit rate limit, keyed apart. The database opens
// only for the store.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const secret = turnstileSecret();
  return handleVote(request, {
    site: pagesSite(),
    allow: allowSubmit,
    verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
    voterKey,
    asKnown: async (input) => {
      const key = await outboxKey();
      return withPagesDb((db) => voteAsKnown(db, key, input));
    },
    byEmail: async (input) => {
      const key = await outboxKey();
      return withPagesDb((db) => voteByEmail(db, key, { ...input, now: new Date() }));
    },
    enqueue,
    rebuild: enqueueRebuild,
  });
}

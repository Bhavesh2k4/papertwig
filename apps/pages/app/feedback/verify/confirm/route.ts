import { confirmVoter } from "@papertwig/db/public-vote";
import {
  allowSubmit,
  enqueue,
  enqueueRebuild,
  outboxKey,
  pagesSite,
  voterKey,
  withPagesDb,
} from "@/lib/server.ts";
import { handleVoterConfirm } from "@/lib/voter-confirm.ts";

// POST /feedback/verify/confirm: a voter confirms their email (Phase 7 slice 1b). Checks
// and order in lib/voter-confirm.ts. Tries share the submit rate limit, keyed apart.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleVoterConfirm(request, {
    site: pagesSite(),
    allow: allowSubmit,
    voterKey,
    confirm: async (projectSlug, tokenHash) => {
      const key = await outboxKey();
      return withPagesDb((db) =>
        confirmVoter(db, key, { projectSlug, tokenHash, now: new Date() }),
      );
    },
    rebuild: enqueueRebuild,
    enqueue,
  });
}

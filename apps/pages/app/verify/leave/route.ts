import { leaveWaitlist } from "@papertwig/db/public-waitlist-status";
import { allowSubmit, nudgePositions, pagesSite, withPagesDb } from "@/lib/server.ts";
import { handleLeave } from "@/lib/verify.ts";

// POST /verify/leave: a waitlist member removes themselves (Phase 4 slice 7). Checks and
// order in lib/verify.ts. Tries share the submit rate limit, keyed apart from confirming.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleLeave(request, {
      site,
      allow: allowSubmit,
      leave: async (project, tokenHash, now) => {
        const left = await leaveWaitlist(db, project, tokenHash, now);
        if (left) await nudgePositions(); // committed: the places behind move up
        return left;
      },
      now: () => new Date(),
    }),
  );
}

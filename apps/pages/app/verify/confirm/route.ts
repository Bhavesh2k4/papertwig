import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { verifyEntry } from "@papertwig/db/public-waitlist";
import { allowSubmit, nudgePositions, pagesSite, withPagesDb } from "@/lib/server.ts";
import { handleVerify } from "@/lib/verify.ts";

// POST /verify/confirm: a waitlist visitor confirms their email (Phase 4 slice 2). Checks
// and order in lib/verify.ts. Tries share the submit rate limit, keyed apart. A referred
// entry counts for its referrer here (slice 3), unless it is at a disposable domain.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleVerify(request, {
      site,
      allow: allowSubmit,
      verify: async (project, tokenHash, now) => {
        const done = await verifyEntry(db, project, tokenHash, now, isDisposableEmail);
        if (done) await nudgePositions(); // committed: positions change once confirmed
        return done;
      },
      now: () => new Date(),
    }),
  );
}

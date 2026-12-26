import { voterByProvedEmail } from "@papertwig/db/public-vote";
import { allowSubmit, outboxKey, pagesSite, voterKey, withPagesDb } from "@/lib/server.ts";
import { handleVoterGoogle } from "@/lib/voter-google.ts";

// POST /feedback/google: a voter's email, proved by Google (lib/voter-google.ts).
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleVoterGoogle(request, {
    site: pagesSite(),
    allow: allowSubmit,
    key: outboxKey,
    voterKey,
    voter: (slug, email) => withPagesDb((db) => voterByProvedEmail(db, slug, email)),
    now: () => new Date(),
  });
}

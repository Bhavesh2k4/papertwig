import { readUnsubscribe, UNSUBSCRIBE_PATH } from "@papertwig/core/changelog-notice";
import { unsubscribeVoter } from "@papertwig/db/changelog-notice";
import { pagesSite, voterKey, withPagesDb } from "@/lib/server.ts";
import { handleUnsubscribe } from "@/lib/unsubscribe.ts";

// POST /feedback/unsubscribe/confirm: a voter stops the project's updates (Phase 7 slice 7).
// Checks in lib/unsubscribe.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleUnsubscribe(request, {
    site: pagesSite(),
    page: UNSUBSCRIBE_PATH,
    read: async (query) => readUnsubscribe(await voterKey(), query.get("v"), query.get("t")),
    unsubscribe: (projectSlug, voterId) =>
      withPagesDb((db) => unsubscribeVoter(db, projectSlug, voterId)),
  });
}

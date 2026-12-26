import { INVITE_STOP_PATH, readInviteLink } from "@papertwig/core/testimonial-invite";
import { stopInvites } from "@papertwig/db/public-invite";
import { pagesSite, voterKey, withPagesDb } from "@/lib/server.ts";
import { handleUnsubscribe } from "@/lib/unsubscribe.ts";

// POST /testimonial/unsubscribe/confirm: an invited customer gets no more of the project's
// invites (Phase 10). Checks in lib/unsubscribe.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleUnsubscribe(request, {
    site: pagesSite(),
    page: INVITE_STOP_PATH,
    read: async (query) => readInviteLink(await voterKey(), "stop", query.get("i"), query.get("t")),
    unsubscribe: (projectSlug, id) => withPagesDb((db) => stopInvites(db, projectSlug, id)),
  });
}

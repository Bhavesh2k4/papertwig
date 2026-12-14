import { handleEvents } from "@/lib/events.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { allowEvents, pagesSite, selfVisitKey, withPagesDb, writeEvents } from "@/lib/server.ts";

// POST /api/events: form analytics from a form's page (Phase 5 slice 7). Checks and order
// in lib/events.ts. Under /api, which no form slug can take (core RESERVED_FORM_SLUGS).
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  const host = request.headers.get("host");
  return withPagesDb((db) =>
    handleEvents(request, {
      site,
      allow: allowEvents,
      // The same loader as the form's page: Postgres says which version is live.
      findLive: (_project, form) => loadPublishedForm(db, host, form),
      key: selfVisitKey,
      write: writeEvents,
    }),
  );
}

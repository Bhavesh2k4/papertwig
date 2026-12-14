import { handleSelf } from "@/lib/events.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { pagesSite, selfVisitKey, withPagesDb } from "@/lib/server.ts";

// GET /api/self?form=<slug>&expires=&sig=: the app's "open the live page" link (Phase 5
// slice 7). A valid one keeps this browser's visits out of the form's analytics; either
// way it sends the browser on to the form. Details in lib/events.ts.
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const site = pagesSite();
  const host = request.headers.get("host");
  return withPagesDb((db) =>
    handleSelf(request, {
      site,
      findLive: (_project, form) => loadPublishedForm(db, host, form),
      key: selfVisitKey,
      now: () => new Date(),
    }),
  );
}

import { handleSelf } from "@/lib/events.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { pagesSite, selfVisitKey, withPagesDb } from "@/lib/server.ts";
import { findOpenWall } from "@/lib/wall-source.ts";

// GET /api/self?form=<slug>&expires=&sig= (or ?wall=<slug>, Phase 8 exit gate): the app's
// "open the live page" link (Phase 5 slice 7). A valid one keeps this browser's visits out
// of the workspace's analytics; either way it sends the browser on to the page. Details in
// lib/events.ts. Only a form is looked up in Postgres; a wall comes from its KV copy.
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  const host = request.headers.get("host");
  return handleSelf(request, {
    site: pagesSite(),
    findLive: (_project, form) => withPagesDb((db) => loadPublishedForm(db, host, form)),
    findWall: findOpenWall,
    key: selfVisitKey,
    now: () => new Date(),
  });
}

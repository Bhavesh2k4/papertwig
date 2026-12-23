import { isLocked } from "@papertwig/core/entitlements";
import { PLANS } from "@papertwig/core/plans";
import { workspacePlan } from "@papertwig/db/workspace";
import { handleEvents } from "@/lib/events.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { allowEvents, pagesSite, selfVisitKey, withPagesDb, writeEvents } from "@/lib/server.ts";
import { findOpenWall } from "@/lib/wall-source.ts";

// POST /api/events: form analytics from a form's page (Phase 5 slice 7), and a wall's view
// (Phase 8 exit gate). Checks and order in lib/events.ts. Under /api, which no form slug
// can take (core RESERVED_FORM_SLUGS). Only a form's event opens Postgres; a wall's reads
// its KV copy.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const host = request.headers.get("host");
  return handleEvents(request, {
    site: pagesSite(),
    allow: allowEvents,
    // The same loader as the form's page: Postgres says which version is live. A project
    // locked after a downgrade counts nothing, as its page takes no responses.
    findLive: (_project, form) =>
      withPagesDb(async (db) => {
        const live = await loadPublishedForm(db, host, form);
        if (!live) return null;
        const plan = await workspacePlan(db, live.workspaceId);
        return isLocked(live.olderProjects, PLANS[plan].limits.projects) ? null : live;
      }),
    findWall: findOpenWall,
    key: selfVisitKey,
    write: writeEvents,
  });
}

import { isLocked } from "@papertwig/core/entitlements";
import { PLANS } from "@papertwig/core/plans";
import { workspacePlan } from "@papertwig/db/workspace";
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
      // The same loader as the form's page: Postgres says which version is live. A project
      // locked after a downgrade counts nothing, as its page takes no responses.
      findLive: async (_project, form) => {
        const live = await loadPublishedForm(db, host, form);
        if (!live) return null;
        const plan = await workspacePlan(db, live.workspaceId);
        return isLocked(live.olderProjects, PLANS[plan].limits.projects) ? null : live;
      },
      key: selfVisitKey,
      write: writeEvents,
    }),
  );
}

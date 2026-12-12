import { findLiveForm } from "@papertwig/db/public-form";
import { allowSubmit, pagesSite, withPagesDb } from "@/lib/server.ts";
import { handleUnlock } from "@/lib/unlock.ts";

// POST /unlock?form=<slug>: a visitor types a form's password (builder refresh). Checks
// and order in lib/unlock.ts. Guesses share the submit rate limit, keyed apart.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleUnlock(request, {
      site,
      allow: allowSubmit,
      findLive: (project, form) => findLiveForm(db, project, form),
    }),
  );
}

import { keepProvedEmail } from "@papertwig/db/email-code";
import { findSubmitTarget } from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import { handleFormGoogle } from "@/lib/email-code.ts";
import { handleGoogleWindow } from "@/lib/google-window.ts";
import { allowSubmit, appOrigin, outboxKey, pagesSite, withPagesDb } from "@/lib/server.ts";

// GET /verify/google: the window behind every "Continue with Google" (lib/google-window.ts).
// POST /verify/google?form=<slug>: a form's email question, answered that way (lib/email-code.ts).
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return handleGoogleWindow(request, {
    site: pagesSite(),
    allow: allowSubmit,
    key: outboxKey,
    app: appOrigin(),
    now: () => new Date(),
  });
}

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleFormGoogle(request, {
      site,
      allow: allowSubmit,
      key: outboxKey,
      findTarget: (project, form, versionId) => findSubmitTarget(db, project, form, versionId),
      plan: (workspaceId) => workspacePlan(db, workspaceId),
      keep: ({ workspaceId, formId }, email, now) =>
        keepProvedEmail(db, workspaceId, { place: { formId }, email, now }),
      now: () => new Date(),
    }),
  );
}

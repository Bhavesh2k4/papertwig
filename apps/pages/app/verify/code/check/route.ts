import { checkEmailCode } from "@papertwig/db/email-code";
import { findSubmitTarget } from "@papertwig/db/public-submission";
import { handleCheckCode } from "@/lib/email-code.ts";
import { allowSubmit, pagesSite, withPagesDb } from "@/lib/server.ts";

// POST /verify/code/check?form=<slug>: a visitor types the code they were emailed. Checks and
// order in lib/email-code.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  return withPagesDb((db) =>
    handleCheckCode(request, {
      site,
      allow: allowSubmit,
      findTarget: (project, form, versionId) => findSubmitTarget(db, project, form, versionId),
      check: (t, guess) =>
        checkEmailCode(db, t.workspaceId, { place: { formId: t.formId }, ...guess }),
      now: () => new Date(),
    }),
  );
}

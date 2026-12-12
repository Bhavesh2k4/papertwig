import { verifyTurnstile } from "@papertwig/core/turnstile";
import {
  findSubmitTarget,
  storeSubmission,
  submissionExists,
} from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import {
  allowSubmit,
  enqueue,
  outboxKey,
  pagesSite,
  turnstileSecret,
  withPagesDb,
} from "@/lib/server.ts";
import { handleSubmit } from "@/lib/submit.ts";

// POST /submit?form=<slug>: a visitor's response to a published form (Phase 3 slice 7).
// Checks and order in lib/submit.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  const secret = turnstileSecret();
  return withPagesDb((db) =>
    handleSubmit(request, {
      site,
      allow: allowSubmit,
      findTarget: (project, form, versionId) => findSubmitTarget(db, project, form, versionId),
      exists: (t, key) => submissionExists(db, t.workspaceId, t.formId, key),
      verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
      plan: workspacePlan,
      store: (t, row) => storeSubmission(db, t.workspaceId, row),
      outboxKey,
      enqueue,
      now: () => new Date(),
    }),
  );
}

import { eventDataPoints } from "@papertwig/core/form-events";
import { verifyTurnstile } from "@papertwig/core/turnstile";
import { isEmailConfirmed } from "@papertwig/db/email-code";
import {
  findSubmitTarget,
  storeSubmission,
  submissionExists,
} from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import { log } from "@papertwig/platform/log";
import { isOwnVisit } from "@/lib/events.ts";
import {
  allowSubmit,
  enqueue,
  outboxKey,
  pagesSite,
  selfVisitKey,
  turnstileSecret,
  withPagesDb,
  writeEvents,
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
      plan: (workspaceId) => workspacePlan(db, workspaceId),
      confirmed: (t, id, email, now) =>
        isEmailConfirmed(db, t.workspaceId, { place: { formId: t.formId }, id, email, now }),
      store: (t, row) => storeSubmission(db, t.workspaceId, row),
      outboxKey,
      enqueue,
      completed: async (t, req) => {
        try {
          if (await isOwnVisit(req, t.workspaceId, { key: selfVisitKey })) return;
          writeEvents(eventDataPoints(t.workspaceId, t.formId, "complete"));
        } catch (err) {
          log.warn("events.complete", { error: err instanceof Error ? err.name : "unknown" });
        }
      },
      now: () => new Date(),
    }),
  );
}

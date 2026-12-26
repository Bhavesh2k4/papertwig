import { verifyTurnstile } from "@papertwig/core/turnstile";
import { sendEmailCode } from "@papertwig/db/email-code";
import { findSubmitTarget } from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import { handleSendCode } from "@/lib/email-code.ts";
import {
  allowSubmit,
  enqueue,
  outboxKey,
  pagesSite,
  turnstileSecret,
  withPagesDb,
} from "@/lib/server.ts";

// POST /verify/code?form=<slug>: emails a visitor the code that confirms their address. Checks
// and order in lib/email-code.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const site = pagesSite();
  const secret = turnstileSecret();
  return withPagesDb((db) =>
    handleSendCode(request, {
      site,
      allow: allowSubmit,
      findTarget: (project, form, versionId) => findSubmitTarget(db, project, form, versionId),
      verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
      plan: (workspaceId) => workspacePlan(db, workspaceId),
      send: async (t, email, now) => {
        const input = {
          place: { formId: t.formId },
          name: t.name,
          email,
          key: await outboxKey(),
          now,
        };
        return sendEmailCode(db, t.workspaceId, input);
      },
      enqueue,
      now: () => new Date(),
    }),
  );
}

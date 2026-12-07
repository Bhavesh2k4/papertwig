import { MagicLinkPayload, PermanentError } from "@papertwig/core";
import type { OutboxHandlers } from "@papertwig/db/outbox";
import { magicLinkEmail, type SendResult } from "@papertwig/email";
import { log } from "@papertwig/platform/log";

type Send = (
  message: { from: string; to: string; subject: string; text: string; html: string },
  idempotencyKey: string,
) => Promise<SendResult>;

// One handler per outbox topic. Each must be safe to run twice for the same job id.
export function createHandlers(deps: { send: Send; from: string }): OutboxHandlers {
  return {
    "auth.magic_link": async (job) => {
      const parsed = MagicLinkPayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      const { email, url } = parsed.data;
      const result = await deps.send(
        { from: deps.from, to: email, ...magicLinkEmail(url) },
        `magic-link/${job.id}`,
      );
      if (result.ok) return;
      // Code and status only: never the address or the link.
      log.warn("email.failed", {
        jobId: job.id,
        code: result.code,
        status: result.status ?? undefined,
        permanent: result.permanent,
      });
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
  };
}

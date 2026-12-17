import type { SendResult } from "@papertwig/email";
import { log } from "@papertwig/platform/log";

// Code and status only: never the address, the link or the content.
export function logSendFailure(jobId: string, result: Extract<SendResult, { ok: false }>): void {
  log.warn("email.failed", {
    jobId,
    code: result.code,
    status: result.status ?? undefined,
    permanent: result.permanent,
  });
}

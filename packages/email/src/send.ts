import { Resend } from "resend";
import type { EmailContent } from "./magic-link.ts";

export type SendResult =
  | { ok: true }
  | { ok: false; permanent: boolean; code: string; status: number | null };

// 4xx means the request itself is wrong (bad address, bad key): retrying cannot help.
// 429, 5xx and network failures (no status) are worth retrying.
export function isPermanentStatus(status: number | null): boolean {
  return status !== null && status >= 400 && status < 500 && status !== 429;
}

// `idempotencyKey` makes a retry within 24 hours (Resend's window) send nothing new.
// Never log the address, the content or the key.
export async function sendEmail(
  apiKey: string,
  message: { from: string; to: string } & EmailContent,
  idempotencyKey: string,
): Promise<SendResult> {
  let error: { name: string; statusCode: number | null } | null;
  try {
    ({ error } = await new Resend(apiKey).emails.send(message, { idempotencyKey }));
  } catch (err) {
    const code = err instanceof Error ? err.name : "unknown";
    return { ok: false, permanent: false, code, status: null };
  }
  if (!error) return { ok: true };
  return {
    ok: false,
    permanent: isPermanentStatus(error.statusCode),
    code: error.name,
    status: error.statusCode,
  };
}

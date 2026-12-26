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

// Resend's code when the key was already used with a different message. Our keys name one
// job and one recipient, so the email for that pair already went out (the job retried after
// more responses arrived, or the form was renamed meanwhile).
export const IDEMPOTENCY_KEY_USED = "invalid_idempotent_request";
// Another request with the same key is still running: worth retrying, though a 409.
const KEY_BUSY = "concurrent_idempotent_requests";

// `idempotencyKey` makes a retry within 24 hours (Resend's window) send nothing new.
// Never log the address, the content or the key.
export async function sendEmail(
  apiKey: string,
  message: {
    from: string;
    to: string;
    replyTo?: string;
    headers?: Record<string, string>;
  } & EmailContent,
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
    permanent: isPermanentStatus(error.statusCode) && error.name !== KEY_BUSY,
    code: error.name,
    status: error.statusCode,
  };
}

export type BatchMessage = { from: string; to: string; headers?: Record<string, string> } & Omit<
  EmailContent,
  "attachments"
>;

/**
 * Up to 100 emails in one Resend call (its batch limit), for the changelog's notices. One
 * bad address doesn't stop the others (permissive validation): `refused` counts those.
 * `idempotencyKey` makes a retry within 24 hours send nothing new.
 */
export async function sendEmailBatch(
  apiKey: string,
  messages: readonly BatchMessage[],
  idempotencyKey: string,
): Promise<SendResult & { refused?: number }> {
  if (messages.length === 0) return { ok: true };
  let result: Awaited<ReturnType<Resend["batch"]["send"]>>;
  try {
    result = await new Resend(apiKey).batch.send([...messages], {
      idempotencyKey,
      batchValidation: "permissive",
    });
  } catch (err) {
    const code = err instanceof Error ? err.name : "unknown";
    return { ok: false, permanent: false, code, status: null };
  }
  const { error } = result;
  if (!error) {
    const refused = (result.data as { errors?: unknown[] } | null)?.errors?.length ?? 0;
    return { ok: true, refused };
  }
  return {
    ok: false,
    permanent: isPermanentStatus(error.statusCode) && error.name !== KEY_BUSY,
    code: error.name,
    status: error.statusCode,
  };
}

import { Resend } from "resend";
import { z } from "zod";
import { PermanentError } from "../db/outbox.ts";

// Runs in the jobs Worker (spikes/02-jobs) from the outbox. Never log the address, the URL
// or the token.

export const MagicLinkData = z.object({ email: z.email(), url: z.url() });

// 4xx means the request itself is wrong (bad address, bad key): retrying cannot help.
// 429 and 5xx are worth retrying.
export function isPermanentEmailError(error: { statusCode: number | null }): boolean {
  const s = error.statusCode;
  return s !== null && s >= 400 && s < 500 && s !== 429;
}

// `jobId` is the outbox row id. Resend keeps idempotency keys for 24 hours, so a retry
// within that window does not send a second email.
export async function sendMagicLinkEmail(apiKey: string, data: unknown, jobId: string): Promise<void> {
  const parsed = MagicLinkData.safeParse(data);
  if (!parsed.success) throw new PermanentError("invalid_payload");
  const { email, url } = parsed.data;
  const { error } = await new Resend(apiKey).emails.send(
    {
      from: "Papertwig <onboarding@resend.dev>",
      to: email,
      subject: "Your Papertwig sign-in link",
      text: `Sign in to Papertwig:\n\n${url}\n\nThis link works once and expires in 10 minutes. If you did not ask for it, ignore this email.`,
    },
    { idempotencyKey: `magic-link/${jobId}` },
  );
  if (error) {
    console.error(JSON.stringify({ op: "email.magic_link", jobId, name: error.name, status: error.statusCode }));
    if (isPermanentEmailError(error)) throw new PermanentError(error.name);
    throw new Error("magic link email failed");
  }
}

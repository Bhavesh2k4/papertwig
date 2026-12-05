import { z } from "zod";

// Outbox message shapes and rules shared by the app (writes rows) and the jobs Worker
// (processes them). The queue message carries only the row id; everything else is read
// from the row, so a forged message can at most trigger a row that already exists.

export const OutboxTopic = z.enum(["auth.magic_link"]);
export type OutboxTopic = z.infer<typeof OutboxTopic>;

export const OutboxMessage = z.object({ id: z.uuid() });
export type OutboxMessage = z.infer<typeof OutboxMessage>;

// One delivery plus five queue retries; after that the message goes to the dead-letter
// queue and the sweeper stops re-enqueueing the row.
export const MAX_ATTEMPTS = 6;

// Payload of `auth.magic_link`. Sealed in the row (it holds a live sign-in link).
export const MagicLinkPayload = z.object({ email: z.email(), url: z.url() });
export type MagicLinkPayload = z.infer<typeof MagicLinkPayload>;

// Thrown by a handler when retrying cannot help (for example a 4xx from the email API).
export class PermanentError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "PermanentError";
    this.code = code;
  }
}

// A short code safe to store and log: the error class or permanent code, never a message.
export function errorCode(err: unknown): string {
  const name =
    err instanceof PermanentError ? err.code : err instanceof Error ? err.name : "unknown";
  return name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "unknown";
}

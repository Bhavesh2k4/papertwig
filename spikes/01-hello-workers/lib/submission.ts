import { z } from "zod";
import { TOPICS } from "./topics.ts";
import type { TurnstileResult } from "./turnstile.ts";

// Slice 8 sample form: a few realistic fields, checked on the server. Unknown fields
// (including any `workspaceId`) are dropped by z.object. Server only: the client form
// imports lib/topics.ts, never this file, so Zod stays out of the browser.

export const Submission = z.object({
  email: z.email().max(254),
  name: z.string().trim().min(1).max(100),
  topic: z.enum(TOPICS),
  message: z.string().trim().max(2000),
});

export type Answers = z.infer<typeof Submission>;

export type SubmitResult = { ok: true } | { ok: false; error: string } | null;

export type SubmitDeps = {
  verifyHuman: () => Promise<TurnstileResult>;
  // Resolves the project from the request host and stores the answers under the project's
  // workspace. Returns false when the host names no project.
  store: (answers: Answers) => Promise<boolean>;
};

export type SubmitOutcome = {
  result: Exclude<SubmitResult, null>;
  step: "invalid" | "turnstile" | "no_project" | "stored";
  ms: { turnstile?: number; store?: number };
};

// Order: validate (free), then Turnstile (one fetch), then the database, so bad or bot
// input never costs a query.
export async function handleSubmit(form: FormData, deps: SubmitDeps): Promise<SubmitOutcome> {
  const parsed = Submission.safeParse({
    email: form.get("email"),
    name: form.get("name"),
    topic: form.get("topic"),
    message: form.get("message") ?? "",
  });
  if (!parsed.success) {
    return { result: { ok: false, error: "Please check the fields and try again." }, step: "invalid", ms: {} };
  }

  let t = performance.now();
  const human = await deps.verifyHuman();
  const turnstile = performance.now() - t;
  if (!human.ok) {
    return { result: { ok: false, error: "Verification failed. Please try again." }, step: "turnstile", ms: { turnstile } };
  }

  t = performance.now();
  const stored = await deps.store(parsed.data);
  const store = performance.now() - t;
  if (!stored) return { result: { ok: false, error: "Not found." }, step: "no_project", ms: { turnstile, store } };
  return { result: { ok: true }, step: "stored", ms: { turnstile, store } };
}

import { checkSubmission, type FormDefinition } from "@papertwig/core";
import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import {
  answerUploads,
  isHoneypotFilled,
  problemsByQuestion,
  SUBMIT_BODY_BYTES,
  SUBMIT_ERRORS,
  SubmitBody,
  SubmitQuery,
  submitReply,
} from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { readCapped } from "@papertwig/core/upload";
import type {
  NewSubmission,
  StoreSubmissionResult,
  SubmitTarget,
} from "@papertwig/db/public-submission";

// A visitor's response (Phase 3 slice 7; ARCHITECTURE.md, Submit). Its own file, with the
// database, Turnstile and rate limiter passed in, so it is tested without Workers.
//
// Cheapest refusal first: host, same origin, query, rate limit, body, the version the page
// showed, the answers (walked and checked on the server, core checkSubmission). A response
// already stored under the page's idempotency key is answered as success before Turnstile,
// whose tokens work once, so a retry after a lost reply succeeds. Then Turnstile, then the
// honeypot (a filled one is stored as spam and the visitor sees success), then one
// transaction stores, counts and attaches files. Answers are never logged.

export type SubmitDeps = {
  site: PagesSite;
  /** False when this visitor has sent too many responses in the last minute. */
  allow: (key: string) => Promise<boolean>;
  findTarget: (
    projectSlug: string,
    formSlug: string,
    versionId: string,
  ) => Promise<SubmitTarget | null>;
  exists: (target: SubmitTarget, idempotencyKey: string) => Promise<boolean>;
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  plan: (workspaceId: string) => PlanKey;
  store: (target: SubmitTarget, row: NewSubmission) => Promise<StoreSubmissionResult>;
  now: () => Date;
};

const refuse = (status: number, message: string, problems?: Record<string, string>) =>
  submitReply(status, problems ? { ok: false, message, problems } : { ok: false, message });

export async function handleSubmit(request: Request, deps: SubmitDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? projectFromHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, SUBMIT_ERRORS.notTaking);
  // Only the form's own page may send responses: another site cannot post through a
  // visitor's browser. Fetch sends Origin on every POST.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) {
    return refuse(403, SUBMIT_ERRORS.notTaking);
  }
  const query = SubmitQuery.safeParse({ form: new URL(request.url).searchParams.get("form") });
  if (!query.success) return refuse(400, SUBMIT_ERRORS.badRequest);

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`submit:${ip ?? "local"}`))) return refuse(429, SUBMIT_ERRORS.tooMany);

  const body = await readBody(request);
  if (body === "too_big") return refuse(413, SUBMIT_ERRORS.badRequest);
  const input = SubmitBody.safeParse(body);
  if (!input.success) return refuse(400, SUBMIT_ERRORS.badRequest);

  const target = await deps.findTarget(projectSlug, query.data.form, input.data.versionId);
  if (!target) return refuse(404, SUBMIT_ERRORS.notTaking);
  // Every version was checked in full when it was published (core publishProblems).
  const definition = target.schema as FormDefinition;
  const checked = checkSubmission(definition, input.data);
  if (!checked.success) {
    return refuse(400, SUBMIT_ERRORS.invalid, problemsByQuestion(checked.issues));
  }

  if (await deps.exists(target, input.data.idempotencyKey)) return submitReply(200, { ok: true });

  const human = await deps.verify(input.data.turnstileToken, ip, host);
  if (!human.ok) return refuse(403, SUBMIT_ERRORS.human);

  const limits = PLANS[deps.plan(target.workspaceId)].limits;
  const stored = await deps.store(target, {
    formId: target.formId,
    versionId: target.versionId,
    idempotencyKey: input.data.idempotencyKey,
    answers: checked.data.answers,
    hidden: checked.data.hidden,
    spam: isHoneypotFilled(input.data.website),
    uploads: answerUploads(definition, checked.data.answers),
    responsesLimit: limits.responses,
    submissionFileBytes: limits.submissionFileBytes,
    now: deps.now(),
  });
  if (stored.ok) return submitReply(stored.duplicate ? 200 : 201, { ok: true });
  if (stored.error === "files") return refuse(409, SUBMIT_ERRORS.files);
  if (stored.error === "files_too_big") return refuse(413, SUBMIT_ERRORS.tooBig);
  return refuse(404, SUBMIT_ERRORS.notTaking);
}

/** The JSON body within SUBMIT_BODY_BYTES; anything unreadable is null (a 400). */
async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > SUBMIT_BODY_BYTES) return "too_big";
  const bytes = await readCapped(request.body, SUBMIT_BODY_BYTES);
  if (bytes === "too_big") return bytes;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

import type { FormDefinition } from "@papertwig/core";
import {
  CheckCodeBody,
  CODE_BODY_BYTES,
  CODE_ERRORS,
  CodeQuery,
  type CodeReply,
  SendCodeBody,
} from "@papertwig/core/email-code";
import { isLocked } from "@papertwig/core/entitlements";
import {
  AVAILABILITY_MESSAGES,
  answeredCookie,
  availability,
  readCookie,
  unlockCookie,
  withPlan,
} from "@papertwig/core/form-access";
import { answerProblem } from "@papertwig/core/form-check";
import { checkUnlock } from "@papertwig/core/form-password";
import { FormGoogleBody, googleEmail } from "@papertwig/core/google-email";
import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { pagesHost } from "@papertwig/core/pages-url";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import { SUBMIT_ERRORS } from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { readCapped } from "@papertwig/core/upload";
import { normaliseEmail } from "@papertwig/core/waitlist";
import type { SendCodeResult } from "@papertwig/db/email-code";
import type { SubmitTarget } from "@papertwig/db/public-submission";
import { type HostSite, projectOfHost } from "./host.ts";

// "Verify email" on a form (owner, 2026-12-26; core email-code.ts): POST /verify/code?form=<slug>
// emails a code to the address typed in, POST /verify/code/check takes a guess. Both start as
// handleSubmit does: host, same origin, rate limit, body, the version shown, the form's
// password. A send also needs an open form, an email question that asks for codes on this plan
// and a Turnstile token, since it emails an address nobody has proved is theirs. POST
// /verify/google takes Google's word for the address instead (core google-email.ts), on the same
// terms but with nothing to send, so no Turnstile. Addresses and codes are never logged.

type CommonDeps = {
  site: HostSite;
  /** False when this visitor has asked too often in the last minute. */
  allow: (key: string) => Promise<boolean>;
  findTarget: (
    projectSlug: string,
    formSlug: string,
    versionId: string,
  ) => Promise<SubmitTarget | null>;
  now: () => Date;
};

export type SendCodeDeps = CommonDeps & {
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  plan: (workspaceId: string) => Promise<PlanKey>;
  send: (target: SubmitTarget, email: string, now: Date) => Promise<SendCodeResult>;
  /** Wakes the jobs Worker for a committed outbox row; never throws. */
  enqueue: (jobId: string) => Promise<void>;
};

export type CheckCodeDeps = CommonDeps & {
  check: (
    target: SubmitTarget,
    guess: { id: string; code: string; now: Date },
  ) => Promise<"ok" | "wrong" | "expired">;
};

const reply = (status: number, body: CodeReply) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string) => reply(status, { ok: false, message });

export async function handleSendCode(request: Request, deps: SendCodeDeps): Promise<Response> {
  const asked = await open(request, deps, "code", SendCodeBody);
  if (asked instanceof Response) return asked;
  const { target, body, projectSlug, ip } = asked;
  const now = deps.now();
  const email = normaliseEmail(body.email);
  const problem = await emailProblem(asked, email, deps, now);
  if (problem) return problem;

  const human = await deps.verify(body.turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, SUBMIT_ERRORS.human);
  const sent = await deps.send(target, email, now);
  if (!sent.ok)
    return refuse(429, sent.error === "too_soon" ? CODE_ERRORS.tooSoon : CODE_ERRORS.tooMany);
  await deps.enqueue(sent.jobId);
  return reply(201, { ok: true, id: sent.id });
}

export type FormGoogleDeps = CommonDeps & {
  key: () => Promise<CryptoKey>;
  plan: (workspaceId: string) => Promise<PlanKey>;
  /** Keeps the proof and gives its id, as a code's. */
  keep: (target: SubmitTarget, email: string, now: Date) => Promise<string>;
};

/** POST /verify/google?form=<slug>: the email Google proved, in place of a code. */
export async function handleFormGoogle(request: Request, deps: FormGoogleDeps): Promise<Response> {
  const asked = await open(request, deps, "google", FormGoogleBody);
  if (asked instanceof Response) return asked;
  const now = deps.now();
  const email = await googleEmail(await deps.key(), asked.body, asked.origin, now);
  if (!email) return refuse(400, GOOGLE_ERRORS.failed);
  const problem = await emailProblem(asked, email, deps, now);
  if (problem) return problem;
  return reply(201, { ok: true, id: await deps.keep(asked.target, email, now), email });
}

/**
 * Why this email can't be verified here, as the reply that says so: the form is closed, the
 * question doesn't ask for it on this plan, or doesn't take that address.
 */
async function emailProblem(
  {
    target,
    body,
    cookies,
  }: { target: SubmitTarget; body: { questionId: string }; cookies: string | null },
  email: string,
  deps: { plan: (workspaceId: string) => Promise<PlanKey> },
  now: Date,
): Promise<Response | null> {
  const plan = await deps.plan(target.workspaceId);
  const definition = withPlan(target.schema as FormDefinition, plan);
  const state = availability(definition, {
    now,
    responses: 0,
    answeredBefore: readCookie(cookies, answeredCookie(target.formId)) === "1",
    locked: isLocked(target.olderProjects, PLANS[plan].limits.projects),
  });
  if (state !== "open") return refuse(403, AVAILABILITY_MESSAGES[state]);
  const question = definition.questions.find((q) => q.id === body.questionId);
  if (question?.type !== "email" || !question.verify) return refuse(400, SUBMIT_ERRORS.badRequest);
  const problem = answerProblem({ ...question, required: true }, email);
  return problem ? refuse(400, problem) : null;
}

export async function handleCheckCode(request: Request, deps: CheckCodeDeps): Promise<Response> {
  const asked = await open(request, deps, "code-check", CheckCodeBody);
  if (asked instanceof Response) return asked;
  const { id, code } = asked.body;
  const result = await deps.check(asked.target, { id, code, now: deps.now() });
  return result === "ok" ? reply(200, { ok: true }) : refuse(400, CODE_ERRORS[result]);
}

/** What they share: the request read and its form found, or the reply that refuses it. */
async function open<T extends { versionId: string }>(
  request: Request,
  deps: CommonDeps,
  limit: string,
  shape: { safeParse: (body: unknown) => { success: true; data: T } | { success: false } },
) {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, SUBMIT_ERRORS.notTaking);
  const origin = `${deps.site.protocol}//${host}`;
  if (request.headers.get("origin") !== origin) return refuse(403, SUBMIT_ERRORS.notTaking);
  const query = CodeQuery.safeParse({ form: new URL(request.url).searchParams.get("form") });
  if (!query.success) return refuse(400, SUBMIT_ERRORS.badRequest);
  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`${limit}:${ip ?? "local"}`))) return refuse(429, SUBMIT_ERRORS.tooMany);
  const body = shape.safeParse(await readJson(request));
  if (!body.success) return refuse(400, SUBMIT_ERRORS.badRequest);
  const target = await deps.findTarget(projectSlug, query.data.form, body.data.versionId);
  if (!target) return refuse(404, SUBMIT_ERRORS.notTaking);
  const cookies = request.headers.get("cookie");
  const { passwordHash, formId } = target;
  if (
    passwordHash !== null &&
    !(await checkUnlock(passwordHash, formId, readCookie(cookies, unlockCookie(formId))))
  )
    return refuse(403, SUBMIT_ERRORS.locked);
  return { target, body: body.data, projectSlug, origin, ip, cookies };
}

/** The body as JSON, or null when it is too big or not JSON. */
export async function readJson(request: Request): Promise<unknown> {
  const bytes = await readCapped(request.body, CODE_BODY_BYTES);
  if (bytes === "too_big") return null;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

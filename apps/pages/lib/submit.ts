import { checkSubmission, type FormDefinition } from "@papertwig/core";
import { isLocked } from "@papertwig/core/entitlements";
import {
  AVAILABILITY_MESSAGES,
  answeredCookie,
  availability,
  cookieHeader,
  readCookie,
  settingsOf,
  thankYouQuestion,
  unlockCookie,
  withPlan,
} from "@papertwig/core/form-access";
import { checkUnlock } from "@papertwig/core/form-password";
import { UNCONFIRMED_MESSAGE } from "@papertwig/core/form-rules";
import { pagesHost } from "@papertwig/core/pages-url";
import { lockedPast, locksExtra, PLANS, type PlanKey } from "@papertwig/core/plans";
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
import {
  hashVerifyToken,
  newVerifyToken,
  normaliseEmail,
  waitlistEmailQuestion,
} from "@papertwig/core/waitlist";
import { readRefCode } from "@papertwig/core/waitlist-referral";
import { statusLink } from "@papertwig/core/waitlist-status";
import type {
  NewSubmission,
  StoreSubmissionResult,
  SubmitTarget,
} from "@papertwig/db/public-submission";
import type { WaitlistJoin } from "@papertwig/db/public-waitlist";
import { type HostSite, projectOfHost } from "./host.ts";

// A visitor's response (Phase 3 slice 7; ARCHITECTURE.md, Submit). Its own file, with the
// database, Turnstile and rate limiter passed in, so it is tested without Workers.
//
// Cheapest refusal first: host, same origin, query, rate limit, body, the version the page
// showed, the answers (walked and checked on the server, core checkSubmission). A response
// already stored under the page's idempotency key is answered as success before Turnstile,
// whose tokens work once, so a retry after a lost reply succeeds. Then Turnstile, then the
// honeypot (a filled one is stored as spam and the visitor sees success), then one
// transaction stores, counts and attaches files. Answers are never logged.
//
// Builder refresh (DECISIONS 2026-12-12): a form with a password needs this browser's
// unlock cookie before anything else is read. A closed form, or a second response with
// "one response per person" on, is refused after the idempotency check (so a retry of a
// stored response still succeeds), and so is an email that still needs its code; the cap on
// responses, and the plan's on extra ones, are checked inside the store's transaction. A
// stored response to a one-per-person form sets the answered cookie.
//
// Waitlists (Phase 4 slice 2): a join that is not spam carries the email, normalised, and a
// new confirmation link for this host. The store keeps one entry per email; a repeat join
// stores nothing new and is answered exactly like a first one (201), so the reply never
// says whether an email was already listed. A queued confirmation email wakes the jobs
// Worker after the transaction.
//
// Referrals (Phase 4 slice 3): the body's `ref` rides along with the join. The store finds
// the referrer on this form only; a bad or unknown code is ignored, and the reply is the
// same either way.

export type SubmitDeps = {
  site: HostSite;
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
  plan: (workspaceId: string) => Promise<PlanKey>;
  /** Whether this code's row confirms this address for the form (db email-code.ts). */
  confirmed: (target: SubmitTarget, id: string, email: string, now: Date) => Promise<boolean>;
  store: (target: SubmitTarget, row: NewSubmission) => Promise<StoreSubmissionResult>;
  /** Seals waitlist confirmation and webhook jobs (OUTBOX_KEY). */
  outboxKey: () => Promise<CryptoKey>;
  /** Wakes the jobs Worker for a committed outbox row; never throws. */
  enqueue: (jobId: string) => Promise<void>;
  /**
   * Counts a completion in form analytics (Phase 5 slice 7), unless the request carries
   * the owner's cookie; never throws.
   */
  completed: (target: SubmitTarget, request: Request) => Promise<void>;
  now: () => Date;
};

const refuse = (status: number, message: string, problems?: Record<string, string>) =>
  submitReply(status, problems ? { ok: false, message, problems } : { ok: false, message });

export async function handleSubmit(request: Request, deps: SubmitDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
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
  const cookies = request.headers.get("cookie");
  if (
    target.passwordHash !== null &&
    !(await checkUnlock(
      target.passwordHash,
      target.formId,
      readCookie(cookies, unlockCookie(target.formId)),
    ))
  ) {
    return refuse(403, SUBMIT_ERRORS.locked);
  }
  // Every version was checked in full when it was published (core publishProblems).
  const definition = target.schema as FormDefinition;
  const checked = checkSubmission(definition, input.data);
  if (!checked.success) {
    return refuse(400, SUBMIT_ERRORS.invalid, problemsByQuestion(checked.issues));
  }

  if (await deps.exists(target, input.data.idempotencyKey)) return submitReply(200, { ok: true });

  const settings = settingsOf(definition);
  const now = deps.now();
  const plan = await deps.plan(target.workspaceId);
  const limits = PLANS[plan].limits;
  const open = availability(definition, {
    now,
    responses: 0, // the cap is checked in the store's transaction
    answeredBefore: readCookie(cookies, answeredCookie(target.formId)) === "1",
    locked: isLocked(target.olderProjects, limits.projects),
  });
  if (open !== "open") return refuse(403, AVAILABILITY_MESSAGES[open]);

  const emails = await provedEmails(
    target,
    withPlan(definition, plan),
    checked.data.answers,
    input.data.confirmed ?? {},
    deps,
  );
  if (emails.problems) return refuse(400, SUBMIT_ERRORS.invalid, emails.problems);

  // The token is made on the project's own pages host: by the widget there, or on a custom
  // domain by the challenge frame served from it (app/api/challenge), so that is its host.
  const human = await deps.verify(input.data.turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, SUBMIT_ERRORS.human);

  const spam = isHoneypotFilled(input.data.website);
  const answers = checked.data.answers;
  const origin = `${deps.site.protocol}//${host}`;
  const stored = await deps.store(target, {
    formId: target.formId,
    versionId: target.versionId,
    idempotencyKey: input.data.idempotencyKey,
    answers,
    hidden: checked.data.hidden,
    variables: checked.data.variables,
    provedEmail: emails.proved,
    spam,
    uploads: answerUploads(definition, answers),
    responsesLimit: lockedPast(plan),
    most: locksExtra(plan)
      ? { locked: limits.extraResponses }
      : { month: limits.responses + limits.extraResponses },
    submissionFileBytes: limits.submissionFileBytes,
    maxResponses: settings.maxResponses,
    waitlist: spam
      ? undefined
      : await waitlistJoin(target, definition, answers, origin, input.data.ref, deps),
    webhooks: spam ? undefined : { key: await deps.outboxKey() },
    emails: spam ? undefined : await responseEmails(target, definition, plan, answers, deps),
    now,
  });
  if (stored.ok) {
    if (!stored.duplicate && stored.jobId) await deps.enqueue(stored.jobId);
    if (!stored.duplicate && stored.webhookJobId) await deps.enqueue(stored.webhookJobId);
    if (!stored.duplicate) for (const id of stored.emailJobIds) await deps.enqueue(id);
    if (!stored.duplicate && !spam) await deps.completed(target, request);
    const reply = submitReply(stored.duplicate ? 200 : 201, { ok: true });
    if (settings.onePerPerson) {
      const secure = deps.site.protocol === "https:";
      reply.headers.append("set-cookie", cookieHeader(answeredCookie(target.formId), "1", secure));
    }
    return reply;
  }
  if (stored.error === "full" || stored.error === "stopped") {
    return refuse(403, AVAILABILITY_MESSAGES[stored.error]);
  }
  if (stored.error === "files") return refuse(409, SUBMIT_ERRORS.files);
  if (stored.error === "files_too_big") return refuse(413, SUBMIT_ERRORS.tooBig);
  return refuse(404, SUBMIT_ERRORS.notTaking);
}

/**
 * "Verify email" (core email-code.ts): a problem for each answered email question that asks for
 * a code and whose address this browser has not confirmed, or none and the first proved address,
 * lower case. A question the path skipped has no answer here.
 */
async function provedEmails(
  target: SubmitTarget,
  live: FormDefinition,
  answers: Record<string, unknown>,
  codes: Record<string, string>,
  deps: Pick<SubmitDeps, "confirmed" | "now">,
): Promise<{ problems: Record<string, string> | null; proved: string | null }> {
  const problems: Record<string, string> = {};
  let proved: string | null = null;
  for (const q of live.questions) {
    const email = answers[q.id];
    if (q.type !== "email" || !q.verify || typeof email !== "string") continue;
    const id = Object.hasOwn(codes, q.id) ? codes[q.id] : undefined;
    const address = normaliseEmail(email);
    if (id && (await deps.confirmed(target, id, address, deps.now()))) proved ??= address;
    else problems[q.id] = UNCONFIRMED_MESSAGE;
  }
  return { problems: Object.keys(problems).length > 0 ? problems : null, proved };
}

/**
 * The emails this response asks for (Phase 6 slice 4b), as the published form has them on
 * this plan (withPlan drops what the plan lacks): the owners' instant email, and a thank-you
 * when it has its Email question answered (never on a waitlist, which sends its own
 * confirmation). The store stops the owners' past the month's responses; the job checks the
 * hourly cap.
 */
async function responseEmails(
  target: SubmitTarget,
  definition: FormDefinition,
  plan: PlanKey,
  answers: Record<string, unknown>,
  deps: Pick<SubmitDeps, "outboxKey">,
): Promise<NewSubmission["emails"]> {
  const live = withPlan(definition, plan);
  const notify = settingsOf(live).notify;
  const question = target.kind === "waitlist" ? null : thankYouQuestion(live);
  const answer = question ? answers[question] : undefined;
  const thankYou = typeof answer === "string" && answer.trim() !== "";
  if (!notify && !thankYou) return undefined;
  const notifyLimit = PLANS[plan].limits.responses;
  return { notify, notifyLimit, thankYou, key: await deps.outboxKey() };
}

/**
 * A waitlist join: the email answer, normalised, and a new one-time link to this host's
 * confirm page. Only the token's hash is stored; the link travels sealed in the outbox.
 * Every published waitlist has the email question (core waitlistProblems); without an
 * answer the response is stored as a plain one.
 */
async function waitlistJoin(
  target: SubmitTarget,
  definition: FormDefinition,
  answers: Record<string, unknown>,
  origin: string,
  ref: string | undefined,
  deps: Pick<SubmitDeps, "outboxKey">,
): Promise<WaitlistJoin | undefined> {
  if (target.kind !== "waitlist") return undefined;
  const question = waitlistEmailQuestion(definition);
  const answer = question ? answers[question.id] : undefined;
  if (typeof answer !== "string") return undefined;
  const email = normaliseEmail(answer);
  const token = newVerifyToken();
  const url = statusLink(origin, token);
  return {
    email,
    tokenHash: await hashVerifyToken(token),
    payload: { email, url, formName: target.name },
    key: await deps.outboxKey(),
    ref: readRefCode(ref),
  };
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

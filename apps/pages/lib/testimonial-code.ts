import {
  CheckTestimonialCodeBody,
  CODE_ERRORS,
  type CodeReply,
  SendTestimonialCodeBody,
} from "@papertwig/core/email-code";
import { GoogleProof, googleEmail } from "@papertwig/core/google-email";
import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { pagesHost } from "@papertwig/core/pages-url";
import { SUBMIT_ERRORS } from "@papertwig/core/submit";
import { TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import type { SendCodeResult } from "@papertwig/db/email-code";
import type { Collection } from "@papertwig/db/public-testimonial";
import { readJson } from "./email-code.ts";
import { type HostSite, projectOfHost } from "./host.ts";

// The email a customer paid with, on a project's testimonial page (Phase 10; core purchase.ts):
// POST /testimonial/code emails a code to it, POST /testimonial/code/check takes a guess. As on
// a form (email-code.ts), cheapest refusal first: host, same origin, rate limit, body, the page
// asking for it now; a send also needs a Turnstile token, since it emails an address nobody has
// proved is theirs. Neither says whether that email has paid. Addresses and codes are never logged.

type CommonDeps = {
  site: HostSite;
  /** False when this visitor has asked too often in the last minute. */
  allow: (key: string) => Promise<boolean>;
  find: (projectSlug: string) => Promise<Collection | null>;
  now: () => Date;
};

export type SendTestimonialCodeDeps = CommonDeps & {
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  send: (found: Collection, email: string, now: Date) => Promise<SendCodeResult>;
  /** Wakes the jobs Worker for a committed outbox row; never throws. */
  enqueue: (jobId: string) => Promise<void>;
};

export type CheckTestimonialCodeDeps = CommonDeps & {
  check: (
    found: Collection,
    guess: { id: string; code: string; now: Date },
  ) => Promise<"ok" | "wrong" | "expired">;
};

const reply = (status: number, body: CodeReply) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string) => reply(status, { ok: false, message });

export async function handleSendTestimonialCode(
  request: Request,
  deps: SendTestimonialCodeDeps,
): Promise<Response> {
  const asked = await open(request, deps, "testimonial-code");
  if (asked instanceof Response) return asked;
  const body = SendTestimonialCodeBody.safeParse(asked.body);
  if (!body.success) return refuse(400, TESTIMONIAL_ERRORS.email);
  const { found, projectSlug, ip } = asked;
  const { email, turnstileToken } = body.data;
  const human = await deps.verify(turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, SUBMIT_ERRORS.human);
  const sent = await deps.send(found, email, deps.now());
  if (!sent.ok)
    return refuse(429, sent.error === "too_soon" ? CODE_ERRORS.tooSoon : CODE_ERRORS.tooMany);
  await deps.enqueue(sent.jobId);
  return reply(201, { ok: true, id: sent.id });
}

export async function handleCheckTestimonialCode(
  request: Request,
  deps: CheckTestimonialCodeDeps,
): Promise<Response> {
  const asked = await open(request, deps, "testimonial-code-check");
  if (asked instanceof Response) return asked;
  const body = CheckTestimonialCodeBody.safeParse(asked.body);
  if (!body.success) return refuse(400, SUBMIT_ERRORS.badRequest);
  const result = await deps.check(asked.found, { ...body.data, now: deps.now() });
  return result === "ok" ? reply(200, { ok: true }) : refuse(400, CODE_ERRORS[result]);
}

export type TestimonialGoogleDeps = CommonDeps & {
  key: () => Promise<CryptoKey>;
  /** Keeps the proof and gives its id, as a code's. */
  keep: (found: Collection, email: string, now: Date) => Promise<string>;
};

/** POST /testimonial/google: the email Google proved (core google-email.ts), in place of a code. */
export async function handleTestimonialGoogle(
  request: Request,
  deps: TestimonialGoogleDeps,
): Promise<Response> {
  const asked = await open(request, deps, "testimonial-google");
  if (asked instanceof Response) return asked;
  const proof = GoogleProof.safeParse(asked.body);
  if (!proof.success) return refuse(400, SUBMIT_ERRORS.badRequest);
  const now = deps.now();
  const email = await googleEmail(await deps.key(), proof.data, asked.origin, now);
  if (!email) return refuse(400, GOOGLE_ERRORS.failed);
  return reply(201, { ok: true, id: await deps.keep(asked.found, email, now), email });
}

/** What they share: the request read and its page found, or the reply that refuses it. */
async function open(request: Request, deps: CommonDeps, limit: string) {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, TESTIMONIAL_ERRORS.closed);
  const origin = `${deps.site.protocol}//${host}`;
  if (request.headers.get("origin") !== origin) return refuse(403, TESTIMONIAL_ERRORS.closed);
  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`${limit}:${ip ?? "local"}`)))
    return refuse(429, TESTIMONIAL_ERRORS.tooMany);
  const body = await readJson(request);
  const found = await deps.find(projectSlug);
  if (found?.state !== "open" || !found.asksEmail) return refuse(404, TESTIMONIAL_ERRORS.closed);
  return { found, body, projectSlug, origin, ip };
}

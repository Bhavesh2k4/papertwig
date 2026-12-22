import {
  IDEA_ERRORS,
  type IdeaProblems,
  ideaProblems,
  SUBMIT_IDEA_BODY_BYTES,
  SubmitIdeaBody,
  type SubmitIdeaResponse,
} from "@papertwig/core/feedback";
import { pagesHost } from "@papertwig/core/pages-url";
import { isHoneypotFilled } from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { readCapped } from "@papertwig/core/upload";
import type { SubmitIdeaResult } from "@papertwig/db/public-board";
import { type HostSite, projectOfHost } from "./host.ts";

// A visitor's idea for the project's feedback board (Phase 7 slice 1a): POST
// /feedback/submit on the project's pages host or custom domain. Its own file, with the
// database, Turnstile and rate limiter passed in, so it is tested without Workers.
//
// The same order as a form response (lib/submit.ts), cheapest refusal first: host, same
// origin, rate limit, body, Turnstile, honeypot (a filled one is answered as success and
// nothing is stored). The store checks the board is open and taking ideas, in its
// transaction. The idea waits for approval, so nothing public changes and no job is queued.
// Ideas and addresses are never logged.

export type IdeaSubmitDeps = {
  site: HostSite;
  /** False when this visitor has sent too many in the last minute. */
  allow: (key: string) => Promise<boolean>;
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  store: (projectSlug: string, idea: SubmitIdeaBody) => Promise<SubmitIdeaResult>;
  /** Sends a job now (the idea's webhooks, slice 10). Never throws. */
  enqueue: (jobId: string) => Promise<void>;
};

const reply = (status: number, body: SubmitIdeaResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string, problems?: IdeaProblems) =>
  reply(status, problems ? { ok: false, message, problems } : { ok: false, message });

export async function handleIdeaSubmit(request: Request, deps: IdeaSubmitDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, IDEA_ERRORS.closed);
  // Only the board's own page may send ideas: another site cannot post through a visitor's
  // browser. Fetch sends Origin on every POST.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) {
    return refuse(403, IDEA_ERRORS.closed);
  }

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`idea:${ip ?? "local"}`))) return refuse(429, IDEA_ERRORS.tooMany);

  const body = await readBody(request);
  if (body === "too_big") return refuse(413, IDEA_ERRORS.badRequest);
  if (body === null) return refuse(400, IDEA_ERRORS.badRequest);
  const input = SubmitIdeaBody.safeParse(body);
  if (!input.success) {
    const problems = ideaProblems(input.error.issues);
    return Object.keys(problems).length > 0
      ? refuse(400, "Please check the highlighted fields.", problems)
      : refuse(400, IDEA_ERRORS.badRequest);
  }

  // As on forms: the token is made on the project's own pages host (by the challenge frame
  // from there on a custom domain).
  const human = await deps.verify(input.data.turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, IDEA_ERRORS.human);
  if (isHoneypotFilled(input.data.website)) return reply(201, { ok: true });

  const stored = await deps.store(projectSlug, input.data);
  if (stored.ok) {
    for (const id of stored.webhookJobIds) await deps.enqueue(id);
    return reply(201, { ok: true });
  }
  return refuse(stored.error === "closed" ? 403 : 404, IDEA_ERRORS.closed);
}

/** The JSON body within SUBMIT_IDEA_BODY_BYTES; anything unreadable is null (a 400). */
async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > SUBMIT_IDEA_BODY_BYTES) return "too_big";
  const bytes = await readCapped(request.body, SUBMIT_IDEA_BODY_BYTES);
  if (bytes === "too_big") return bytes;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

import {
  COMMENT_BODY_BYTES,
  COMMENT_ERRORS,
  CommentBody,
  type CommentProblems,
  type CommentResponse,
} from "@papertwig/core/comment";
import { readCookie } from "@papertwig/core/form-access";
import { pagesHost } from "@papertwig/core/pages-url";
import { isHoneypotFilled } from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { readCapped } from "@papertwig/core/upload";
import { readVoterCookie, VOTE_VERIFY_PATH, VOTER_COOKIE } from "@papertwig/core/vote";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { LINK_TOKEN_PARAM } from "@papertwig/core/waitlist-status";
import type { EmailCommentResult, KnownCommentResult } from "@papertwig/db/public-comment";
import { type HostSite, projectOfHost } from "./host.ts";

// A comment on an idea (Phase 7 slice 4): POST /feedback/comment on the project's pages host
// or custom domain. Its own file, with the database, Turnstile, the rate limiter and the
// queue passed in, so it is tested without Workers. As for a vote (lib/vote.ts), cheapest
// refusal first: host, same origin, rate limit, body. Then:
// - a browser this host remembers (the signed `pt_voter` cookie, checked again in the
//   store): posted at once, shown from the board's next rebuild (sent delayed);
// - any other browser: `need_email` until the page sends an address, then Turnstile and the
//   honeypot, and the comment waits for the link emailed to it.
// Addresses, comments and tokens are never logged.

export type CommentDeps = {
  site: HostSite;
  /** False when this visitor has sent too many in the last minute. */
  allow: (key: string) => Promise<boolean>;
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  voterKey: () => Promise<CryptoKey>;
  asKnown: (input: {
    projectSlug: string;
    voterId: string;
    ideaId: string;
    body: string;
    name: string;
  }) => Promise<KnownCommentResult>;
  byEmail: (input: {
    projectSlug: string;
    ideaId: string;
    body: string;
    name: string;
    email: string;
    tokenHash: string;
    url: string;
  }) => Promise<EmailCommentResult>;
  /** Sends a job now: the confirmation email, a shown comment's webhooks. Never throws. */
  enqueue: (jobId: string) => Promise<void>;
  /** Sends the board's rebuild, delayed. Never throws. */
  rebuild: (jobIds: string[]) => Promise<void>;
};

const reply = (status: number, body: CommentResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string, problems?: CommentProblems) =>
  reply(status, { ok: false, message, ...(problems ? { problems } : {}) });

export async function handleComment(request: Request, deps: CommentDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, COMMENT_ERRORS.closed);
  const origin = `${deps.site.protocol}//${host}`;
  // Only the board's own page may comment: another site cannot post through a browser.
  if (request.headers.get("origin") !== origin) return refuse(403, COMMENT_ERRORS.closed);

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`comment:${ip ?? "local"}`))) return refuse(429, COMMENT_ERRORS.tooMany);

  const raw = await readCommentBody(request);
  if (raw === null) return refuse(400, COMMENT_ERRORS.badRequest);
  const input = CommentBody.safeParse(raw);
  if (!input.success) {
    const problems: CommentProblems = {};
    for (const issue of input.error.issues) {
      const field = issue.path[0];
      if ((field === "body" || field === "name" || field === "email") && !problems[field]) {
        problems[field] = issue.message;
      }
    }
    const first = Object.values(problems)[0];
    return refuse(400, first ?? COMMENT_ERRORS.badRequest, problems);
  }
  const { ideaId, body, name } = input.data;

  const voterId = await readVoterCookie(
    await deps.voterKey(),
    readCookie(request.headers.get("cookie"), VOTER_COOKIE),
  );
  if (voterId) {
    const known = await deps.asKnown({ projectSlug, voterId, ideaId, body, name });
    if (known.ok) {
      await deps.rebuild(known.jobIds);
      for (const id of known.webhookJobIds) await deps.enqueue(id);
      return reply(200, { ok: true, state: "posted", comment: known.comment });
    }
    if (known.error !== "unknown_voter") return refuse(403, COMMENT_ERRORS.closed);
    // The voter is gone or of another project: as for a browser never remembered.
  }

  if (input.data.email === undefined) return reply(200, { ok: true, state: "need_email" });
  // As on forms: the token is made on the project's own pages host.
  const human = await deps.verify(input.data.turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, COMMENT_ERRORS.human);
  if (isHoneypotFilled(input.data.website)) return reply(200, { ok: true, state: "check_email" });

  const token = newVerifyToken();
  const stored = await deps.byEmail({
    projectSlug,
    ideaId,
    body,
    name,
    email: input.data.email,
    tokenHash: await hashVerifyToken(token),
    url: `${origin}${VOTE_VERIFY_PATH}?${new URLSearchParams({ [LINK_TOKEN_PARAM]: token })}`,
  });
  if (!stored.ok) return refuse(stored.error === "closed" ? 403 : 404, COMMENT_ERRORS.closed);
  if (stored.state === "check_email") await deps.enqueue(stored.jobId);
  return reply(200, { ok: true, state: stored.state, comment: stored.comment });
}

/** The JSON body within COMMENT_BODY_BYTES; anything unreadable or too big is null (a 400). */
export async function readCommentBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > COMMENT_BODY_BYTES) return null;
  const bytes = await readCapped(request.body, COMMENT_BODY_BYTES);
  if (bytes === "too_big") return null;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

import { readCookie } from "@papertwig/core/form-access";
import { pagesHost } from "@papertwig/core/pages-url";
import { isHoneypotFilled } from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { readCapped } from "@papertwig/core/upload";
import {
  readVoterCookie,
  VOTE_BODY_BYTES,
  VOTE_ERRORS,
  VOTE_VERIFY_PATH,
  VOTER_COOKIE,
  VoteBody,
  type VoteResponse,
  type VoteState,
} from "@papertwig/core/vote";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { LINK_TOKEN_PARAM } from "@papertwig/core/waitlist-status";
import type { EmailVoteResult, KnownVoteResult } from "@papertwig/db/public-vote";
import { type HostSite, projectOfHost } from "./host.ts";

// A vote on an idea, or taking one back (Phase 7 slice 1b): POST /feedback/vote on the
// project's pages host or custom domain. Its own file, with the database, Turnstile, the
// rate limiter and the queue passed in, so it is tested without Workers.
//
// Cheapest refusal first: host, same origin, rate limit, body. Then:
// - a browser this host remembers (the signed `pt_voter` cookie, checked again in the store
//   to be a confirmed voter of this project): counted or removed at once;
// - any other browser: `need_email` until the page sends an address, then Turnstile and the
//   honeypot, and the vote waits for the link emailed to it.
// A change queues the board's rebuild, sent delayed (pages VOTE_REBUILD_SECONDS) so a burst
// of votes is one KV write. Addresses and tokens are never logged.

export type VoteDeps = {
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
    vote: boolean;
  }) => Promise<KnownVoteResult>;
  byEmail: (input: {
    projectSlug: string;
    ideaId: string;
    email: string;
    tokenHash: string;
    url: string;
  }) => Promise<EmailVoteResult>;
  /** Sends the confirmation email's job now. Never throws. */
  enqueue: (jobId: string) => Promise<void>;
  /** Sends the board's rebuild, delayed. Never throws. */
  rebuild: (jobIds: string[]) => Promise<void>;
};

const reply = (status: number, body: VoteResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const done = (state: VoteState) => reply(200, { ok: true, state });
const refuse = (status: number, message: string) => reply(status, { ok: false, message });

export async function handleVote(request: Request, deps: VoteDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, VOTE_ERRORS.closed);
  const origin = `${deps.site.protocol}//${host}`;
  // Only the board's own page may vote: another site cannot vote through a visitor's browser.
  if (request.headers.get("origin") !== origin) return refuse(403, VOTE_ERRORS.closed);

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`vote:${ip ?? "local"}`))) return refuse(429, VOTE_ERRORS.tooMany);

  const body = await readBody(request);
  if (body === null) return refuse(400, VOTE_ERRORS.badRequest);
  const input = VoteBody.safeParse(body);
  if (!input.success) {
    const emailIssue = input.error.issues.some((i) => i.path[0] === "email");
    return refuse(400, emailIssue ? VOTE_ERRORS.email : VOTE_ERRORS.badRequest);
  }
  const { ideaId, vote } = input.data;

  const voterId = await readVoterCookie(
    await deps.voterKey(),
    readCookie(request.headers.get("cookie"), VOTER_COOKIE),
  );
  if (voterId) {
    const known = await deps.asKnown({ projectSlug, voterId, ideaId, vote });
    if (known.ok) {
      await deps.rebuild(known.jobIds);
      return done(known.state);
    }
    if (known.error !== "unknown_voter") return refuse(403, VOTE_ERRORS.closed);
    // The voter is gone or of another project: as for a browser never remembered.
  }

  // Taking back needs a remembered browser: the page shows no take-back otherwise.
  if (!vote) return refuse(403, VOTE_ERRORS.forgotten);
  if (input.data.email === undefined) return done("need_email");

  // As on forms: the token is made on the project's own pages host.
  const human = await deps.verify(input.data.turnstileToken, ip, pagesHost(deps.site, projectSlug));
  if (!human.ok) return refuse(403, VOTE_ERRORS.human);
  if (isHoneypotFilled(input.data.website)) return done("check_email");

  const token = newVerifyToken();
  const stored = await deps.byEmail({
    projectSlug,
    ideaId,
    email: input.data.email,
    tokenHash: await hashVerifyToken(token),
    url: `${origin}${VOTE_VERIFY_PATH}?${new URLSearchParams({ [LINK_TOKEN_PARAM]: token })}`,
  });
  if (!stored.ok) return refuse(stored.error === "closed" ? 403 : 404, VOTE_ERRORS.closed);
  if (stored.state === "check_email") await deps.enqueue(stored.jobId);
  return done(stored.state);
}

/** The JSON body within VOTE_BODY_BYTES; anything unreadable or too big is null (a 400). */
async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > VOTE_BODY_BYTES) return null;
  const bytes = await readCapped(request.body, VOTE_BODY_BYTES);
  if (bytes === "too_big") return null;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

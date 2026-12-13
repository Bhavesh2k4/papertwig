import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { readCapped } from "@papertwig/core/upload";
import { hashVerifyToken, VERIFY_PATH, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { LINK_TOKEN_PARAM } from "@papertwig/core/waitlist-status";

// POST /verify/confirm: confirms a waitlist signup (Phase 4 slice 2). The emailed link's
// page posts its form here by itself once it opens in a browser (owner, 2026-12-13), or
// by its "Confirm my email" button without JavaScript; fetching the link alone, as mail
// scanners do, confirms nothing. The visitor then goes back to their link, which shows
// their status once confirmed (slice 5). The token is never logged, and only its hash is
// looked up, on this host's project only.
//
// POST /verify/leave (slice 7): the "Leave the waitlist" button, behind the same checks.
// The link's page asks first (`leave=1`), so here too opening a link changes nothing.

export const VERIFY_STATUS = ["confirmed", "failed", "invalid", "busy", "left"] as const;
export type VerifyStatus = (typeof VERIFY_STATUS)[number];

/** Asks the link's page to show the leave button. */
export const LEAVE_PARAM = "leave";

type TokenDeps = {
  site: PagesSite;
  /** False when this visitor has tried too many times in the last minute. */
  allow: (key: string) => Promise<boolean>;
  now: () => Date;
};

export type VerifyDeps = TokenDeps & {
  /** Confirms the live link with this hash on this project; null when there is none. */
  verify: (projectSlug: string, tokenHash: string, now: Date) => Promise<object | null>;
};

export type LeaveDeps = TokenDeps & {
  /** Removes the entry this link shows on this project; false when there is none. */
  leave: (projectSlug: string, tokenHash: string, now: Date) => Promise<boolean>;
};

const BODY_BYTES = 1_024;

const notFound = () =>
  new Response("Page not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleVerify(request: Request, deps: VerifyDeps): Promise<Response> {
  const post = await readTokenPost(request, deps, "verify");
  if (post instanceof Response) return post;
  if (post.busy) return back({ status: "busy", token: post.token });
  const done = await deps.verify(post.projectSlug, post.tokenHash, deps.now());
  // Not confirmed now: already confirmed (a second press) or dead, and the link page says
  // which. "failed" also stops that page from posting again by itself.
  return back({ status: done ? "confirmed" : "failed", token: post.token });
}

export async function handleLeave(request: Request, deps: LeaveDeps): Promise<Response> {
  const post = await readTokenPost(request, deps, "leave");
  if (post instanceof Response) return post;
  if (post.busy) return back({ status: "busy", token: post.token, leave: true });
  const left = await deps.leave(post.projectSlug, post.tokenHash, deps.now());
  // Nothing removed: the link is dead (or this was a second press), and its page says so.
  return left ? back({ status: "left" }) : back({ status: null, token: post.token });
}

type TokenPost = { projectSlug: string; token: string; tokenHash: string; busy: boolean };

/**
 * The checks both buttons share: this host's project, a same-origin post, a well-formed
 * token in a small body, and the rate limit (keyed per button). A Response ends the request.
 */
async function readTokenPost(
  request: Request,
  deps: TokenDeps,
  bucket: "verify" | "leave",
): Promise<TokenPost | Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? projectFromHost(deps.site, host) : null;
  if (!host || !projectSlug) return notFound();
  // Browsers send Origin on a form POST; another site cannot press the button for a visitor.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) return notFound();

  const body = await readCapped(request.body, BODY_BYTES).catch(() => null);
  const fields =
    body && body !== "too_big" ? new URLSearchParams(new TextDecoder().decode(body)) : null;
  const token = fields?.get(LINK_TOKEN_PARAM) ?? "";
  if (!VERIFY_TOKEN_PATTERN.test(token)) return back({ status: "invalid" });

  const ip = request.headers.get("cf-connecting-ip");
  const busy = !(await deps.allow(`${bucket}:${ip ?? "local"}`));
  return { projectSlug, token, tokenHash: busy ? "" : await hashVerifyToken(token), busy };
}

/** Back to the person's link, saying what just happened; no token when it was malformed. */
function back(to: { status: VerifyStatus | null; token?: string; leave?: boolean }): Response {
  const query = new URLSearchParams();
  if (to.token) query.set(LINK_TOKEN_PARAM, to.token);
  if (to.leave) query.set(LEAVE_PARAM, "1");
  if (to.status) query.set("status", to.status);
  return new Response(null, {
    status: 303,
    headers: { location: `${VERIFY_PATH}?${query}`, "cache-control": "no-store" },
  });
}

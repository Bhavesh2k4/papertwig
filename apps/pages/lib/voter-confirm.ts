import { COMMENTED_PARAM } from "@papertwig/core/comment";
import { cookieHeader } from "@papertwig/core/form-access";
import { readCapped } from "@papertwig/core/upload";
import { VOTE_VERIFY_PATH, VOTER_COOKIE, voterCookieValue } from "@papertwig/core/vote";
import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { LINK_TOKEN_PARAM } from "@papertwig/core/waitlist-status";
import { type HostSite, projectOfHost } from "./host.ts";

// POST /feedback/verify/confirm: the link emailed for a vote (Phase 7 slice 1b). As for the
// waitlist (lib/verify.ts), the link's page posts here by itself once it runs in a browser,
// or by its button without JavaScript; the link works again until it expires; fetching the link alone, as mail scanners do,
// confirms nothing. Confirming counts the voter's waiting votes and posts their waiting
// comments (slice 4), remembers this browser (the signed `pt_voter` cookie, host-only),
// then goes back to the board, or to the idea of the newest comment it posted. The token is never
// logged; only its hash is looked up, on this host's project only.

export const VOTER_CONFIRM_STATUS = ["failed", "busy", "invalid"] as const;
export type VoterConfirmStatus = (typeof VOTER_CONFIRM_STATUS)[number];

/** On the board after confirming: says the votes now count. */
export const VOTED_PARAM = "voted";

export type VoterConfirmDeps = {
  site: HostSite;
  /** False when this visitor has tried too many times in the last minute. */
  allow: (key: string) => Promise<boolean>;
  voterKey: () => Promise<CryptoKey>;
  /** Confirms the live link with this hash on this project; null when there is none. */
  confirm: (
    projectSlug: string,
    tokenHash: string,
  ) => Promise<{
    voterId: string;
    jobIds: string[];
    webhookJobIds: string[];
    commentIdeaId: string | null;
  } | null>;
  /** Sends the board's rebuild, delayed. Never throws. */
  rebuild: (jobIds: string[]) => Promise<void>;
  /** Sends a job now (the comments' webhooks, slice 10). Never throws. */
  enqueue: (jobId: string) => Promise<void>;
};

const BODY_BYTES = 1_024;

export async function handleVoterConfirm(
  request: Request,
  deps: VoterConfirmDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return notFound();
  // Browsers send Origin on a form POST; another site cannot press the button for a visitor.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) return notFound();

  const body = await readCapped(request.body, BODY_BYTES).catch(() => null);
  const fields =
    body && body !== "too_big" ? new URLSearchParams(new TextDecoder().decode(body)) : null;
  const token = fields?.get(LINK_TOKEN_PARAM) ?? "";
  if (!VERIFY_TOKEN_PATTERN.test(token)) return back("invalid");

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`voter:${ip ?? "local"}`))) return back("busy", token);
  const confirmed = await deps.confirm(projectSlug, await hashVerifyToken(token));
  // Not confirmed: replaced or expired; the link's page says so, and stops
  // posting by itself.
  if (!confirmed) return back("failed", token);
  await deps.rebuild(confirmed.jobIds);
  for (const id of confirmed.webhookJobIds) await deps.enqueue(id);
  const cookie = await voterCookieValue(await deps.voterKey(), confirmed.voterId);
  return new Response(null, {
    status: 303,
    headers: {
      location: confirmed.commentIdeaId
        ? `/feedback/${confirmed.commentIdeaId}?${COMMENTED_PARAM}=1`
        : `/feedback?${VOTED_PARAM}=1`,
      "set-cookie": cookieHeader(VOTER_COOKIE, cookie, deps.site.protocol === "https:"),
      "cache-control": "no-store",
    },
  });
}

/** Back to the link's page, saying what happened; no token when it was malformed. */
function back(status: VoterConfirmStatus, token?: string): Response {
  const query = new URLSearchParams();
  if (token) query.set(LINK_TOKEN_PARAM, token);
  query.set("status", status);
  return new Response(null, {
    status: 303,
    headers: { location: `${VOTE_VERIFY_PATH}?${query}`, "cache-control": "no-store" },
  });
}

function notFound(): Response {
  return new Response("Page not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

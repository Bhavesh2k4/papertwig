import { cookieHeader } from "@papertwig/core/form-access";
import { GoogleProof, googleEmail } from "@papertwig/core/google-email";
import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { VOTE_ERRORS, VOTER_COOKIE, voterCookieValue } from "@papertwig/core/vote";
import { readJson } from "./email-code.ts";
import { type HostSite, projectOfHost } from "./host.ts";

// POST /feedback/google: the email Google proved (core google-email.ts), in place of an emailed
// link. It remembers the browser as opening that link does (voter-confirm.ts); the page then
// sends the vote or comment again, now from a browser this host knows. On every plan. Cheapest
// refusal first: host, same origin, rate limit, body. Addresses are never logged.

export type VoterGoogleDeps = {
  site: HostSite;
  /** False when this visitor has tried too many times in the last minute. */
  allow: (key: string) => Promise<boolean>;
  key: () => Promise<CryptoKey>;
  voterKey: () => Promise<CryptoKey>;
  /** The confirmed voter for this email; null when the project's board isn't open. */
  voter: (projectSlug: string, email: string) => Promise<string | null>;
  now: () => Date;
};

const NO_STORE = { "cache-control": "no-store" };
const refuse = (status: number, message: string) =>
  Response.json({ ok: false, message }, { status, headers: NO_STORE });

export async function handleVoterGoogle(
  request: Request,
  deps: VoterGoogleDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, VOTE_ERRORS.closed);
  const origin = `${deps.site.protocol}//${host}`;
  if (request.headers.get("origin") !== origin) return refuse(403, VOTE_ERRORS.closed);
  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`voter-google:${ip ?? "local"}`))) return refuse(429, VOTE_ERRORS.tooMany);

  const proof = GoogleProof.safeParse(await readJson(request));
  const email = proof.success
    ? await googleEmail(await deps.key(), proof.data, origin, deps.now())
    : null;
  if (!email) return refuse(400, GOOGLE_ERRORS.failed);
  const voterId = await deps.voter(projectSlug, email);
  if (!voterId) return refuse(403, VOTE_ERRORS.closed);
  const cookie = await voterCookieValue(await deps.voterKey(), voterId);
  const headers = {
    ...NO_STORE,
    "set-cookie": cookieHeader(VOTER_COOKIE, cookie, deps.site.protocol === "https:"),
  };
  return Response.json({ ok: true }, { headers });
}

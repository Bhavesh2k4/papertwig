// A waitlist member's status page (Phase 4 slice 5; ARCHITECTURE.md, Waitlist status). The
// confirmation email's link is also the person's own status link: before they confirm it
// shows the confirm button, afterwards their place, their own `?ref=` link and how their
// referrals are doing. No Zod import: the pages Worker and client code both use it.

import { shareLinks } from "./form-access.ts";
import { VERIFY_PATH, VERIFY_TOKEN_PATTERN } from "./waitlist.ts";

/**
 * The query name that carries the link's token. Cloudflare's invocation logs blank values
 * named `token` (DECISIONS, logging), so the token is never kept in them.
 */
export const LINK_TOKEN_PARAM = "token";

/** `https://acme.papertwig.link/verify?token=…`: the person's confirm and status link. */
export function statusLink(origin: string, token: string): string {
  return `${origin}${VERIFY_PATH}?${new URLSearchParams({ [LINK_TOKEN_PARAM]: token })}`;
}

/** The token of an emailed link (statusLink, or a vote's: core vote.ts voteLink), or null. */
export function linkToken(url: string): string | null {
  const token = new URL(url).searchParams.get(LINK_TOKEN_PARAM) ?? "";
  return VERIFY_TOKEN_PATTERN.test(token) ? token : null;
}

/** The waitlist's address with the person's own code, for friends to join through. */
export function referralUrl(formUrl: string, refCode: string): string {
  return `${formUrl}?${new URLSearchParams({ ref: refCode })}`;
}

const NAME_MAX = 80;

/** The words a share carries: fixed, with the waitlist's name on one line, cut to 80. */
export function shareText(formName: string): string {
  const name = formName.replace(/\s+/g, " ").trim();
  const cut = name.length > NAME_MAX ? `${name.slice(0, NAME_MAX - 1)}…` : name;
  return `Join me on the ${cut} waitlist`;
}

/** Share links for the status page: the ending's networks, plus WhatsApp and email. */
export function statusShareLinks(url: string, text: string) {
  const message = encodeURIComponent(`${text}: ${url}`);
  return [
    ...shareLinks(url, text),
    { network: "WhatsApp", href: `https://wa.me/?text=${message}` },
    { network: "Email", href: `mailto:?subject=${encodeURIComponent(text)}&body=${message}` },
  ];
}

export type ReferralProgress = {
  /** Places a counted referral is worth on this waitlist (0 turns it off). */
  boost: number;
  /** Friends who joined through the link and counted (confirmed, not refused). */
  counted: number;
  /** Friends who joined through the link and have not confirmed yet. */
  pending: number;
};

const friends = (n: number) => (n === 1 ? "1 friend" : `${n} friends`);
const places = (n: number) => (n === 1 ? "1 place" : `${n} places`);

/** The status page's lines about referrals, in order; none is empty. */
export function progressLines({ boost, counted, pending }: ReferralProgress): string[] {
  const lines: string[] = [];
  if (counted === 0) lines.push("No friends have joined through your link yet.");
  else if (boost === 0) lines.push(`${friends(counted)} joined through your link.`);
  else
    lines.push(
      `${friends(counted)} joined through your link: you moved up ${places(boost * counted)}.`,
    );
  if (pending > 0)
    lines.push(
      `${friends(pending)} joined but ${pending === 1 ? "hasn't" : "haven't"} confirmed yet.`,
    );
  if (boost > 0) lines.push(`Each friend who joins and confirms moves you up ${places(boost)}.`);
  return lines;
}

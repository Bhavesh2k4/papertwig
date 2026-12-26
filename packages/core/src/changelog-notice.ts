import { z } from "zod";
import { readSignedId, signId } from "./signed-id.ts";

// Closing the loop (Phase 7 slice 7; DECISIONS 2026-12-22): a published changelog post
// emails the confirmed voters (and confirmed authors) of the ideas it shipped, once per
// voter per post, on paid plans. Each email has a
// one-click unsubscribe for that project's updates (not its confirmation links), signed with
// VOTER_KEY under a purpose of its own.

/** Ideas one post can link (shipped in it). */
export const POST_IDEAS_MAX = 20;

/** The wait after publishing before anyone is emailed: unpublishing in it sends nothing. */
export const NOTICE_DELAY_S = 10 * 60;

/** Emails per job: one Resend batch call (its limit is 100), well within a Worker's 50 subrequests. */
export const NOTICE_BATCH = 100;

/**
 * Payload of `changelog.notify`. `site` is the project's pages origin (`https://acme.
 * papertwig.link`), for the post's link and the unsubscribe link: the app knows it, the
 * jobs Worker doesn't. The post and its workspace come from the outbox row and the database.
 */
export const ChangelogNotifyPayload = z.object({ postId: z.uuid(), site: z.url() });
export type ChangelogNotifyPayload = z.infer<typeof ChangelogNotifyPayload>;

/**
 * The unsubscribe page (the email's link: opening it changes nothing, so mail scanners
 * can't unsubscribe anyone), and where its button and mail clients' one-click (the
 * List-Unsubscribe header, RFC 8058) post. Both carry the voter and token in the query.
 */
export const UNSUBSCRIBE_PATH = "/feedback/unsubscribe";
export const UNSUBSCRIBE_CONFIRM_PATH = "/feedback/unsubscribe/confirm";

/** What the signature is for (signed-id.ts), so the link does nothing else. */
const PURPOSE = "unsubscribe";

/** The token in a voter's unsubscribe link: VOTER_KEY's HMAC of their id, for this use only. */
export const unsubscribeToken = (key: CryptoKey, voterId: string): Promise<string> =>
  signId(key, PURPOSE, voterId);

/** `site`'s unsubscribe link for a voter: the page, or where to post. */
export async function unsubscribeUrl(
  key: CryptoKey,
  site: string,
  voterId: string,
  path: typeof UNSUBSCRIBE_PATH | typeof UNSUBSCRIBE_CONFIRM_PATH = UNSUBSCRIBE_PATH,
): Promise<string> {
  const url = new URL(path, site);
  url.searchParams.set("v", voterId);
  url.searchParams.set("t", await unsubscribeToken(key, voterId));
  return url.href;
}

/** The voter a link names, when we signed it; null otherwise. */
export const readUnsubscribe = (
  key: CryptoKey,
  voterId: unknown,
  token: unknown,
): Promise<string | null> => readSignedId(key, PURPOSE, voterId, token);

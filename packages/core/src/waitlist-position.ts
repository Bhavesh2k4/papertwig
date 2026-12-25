// Waitlist positions (Phase 4 slice 4; the rule is the owner's, 2026-12-25; ARCHITECTURE.md,
// Waitlist position). Each entry gets `join_seq` from its waitlist's counter when it joins.
// Confirmed entries are ranked by how many friends they brought, then by `join_seq`; or by
// `join_seq` alone, as the owner chooses. Unconfirmed entries have no position. The jobs
// Worker ranks a whole waitlist with rankEntries and writes the positions that changed (db
// waitlist-position.ts), at most once every POSITIONS_EVERY_MS per waitlist.

/** Who gets in first: whoever brought the most friends, or whoever joined first. */
export const WAITLIST_ORDERS = ["friends", "joined"] as const;
export type WaitlistOrder = (typeof WAITLIST_ORDERS)[number];

/**
 * The order as `waitlist.referral_boost` keeps it: 0 is whoever joined first, anything else
 * whoever brought the most friends. The column once held how many places a friend was worth;
 * only whether it is 0 matters now.
 */
export const ORDER_BOOST: Readonly<Record<WaitlistOrder, number>> = { friends: 5, joined: 0 };
/** `boost` is null before the first join, when the waitlist has no row yet. */
export const orderOf = (boost: number | null): WaitlistOrder =>
  boost === 0 ? "joined" : "friends";

/** The shortest time between two recalculations of one waitlist. */
export const POSITIONS_EVERY_MS = 60_000;

export type RankedEntry = {
  id: string;
  /** From the waitlist's counter at join: unique on the waitlist, never reused. */
  joinSeq: number;
  confirmed: boolean;
  /** The entry whose link they joined through, or null. */
  referredBy: string | null;
  /** True once this entry counted for its referrer (core referralOutcome). */
  counted: boolean;
};

/**
 * Each confirmed entry's position, from 1. Counted friends move a referrer up whether or not
 * the referrer has confirmed; an unconfirmed referrer has no position until they do. With as
 * many friends, the earlier join goes first.
 */
export function rankEntries(
  entries: readonly RankedEntry[],
  order: WaitlistOrder,
): Map<string, number> {
  const friends = new Map<string, number>();
  if (order === "friends") {
    for (const e of entries) {
      if (e.counted && e.referredBy) {
        friends.set(e.referredBy, (friends.get(e.referredBy) ?? 0) + 1);
      }
    }
  }
  const ranked = entries
    .filter((e) => e.confirmed)
    .map((e) => ({ e, friends: friends.get(e.id) ?? 0 }))
    .sort((a, b) => b.friends - a.friends || a.e.joinSeq - b.e.joinSeq);
  return new Map(ranked.map(({ e }, i) => [e.id, i + 1]));
}

// Waitlist positions (Phase 4 slice 4; ARCHITECTURE.md, Waitlist position). Each entry
// gets `join_seq` from its waitlist's counter when it joins. Confirmed entries are ranked
// by `join_seq - boost * counted referrals`, then by `join_seq`; unconfirmed entries have
// no position. The jobs Worker ranks a whole waitlist with rankEntries and writes the
// positions that changed (db waitlist-position.ts), at most once every POSITIONS_EVERY_MS
// per waitlist.

/** Places a confirmed referral moves its referrer up (PRODUCT.md: default 5). */
export const DEFAULT_REFERRAL_BOOST = 5;
/** The owner's setting is a whole number in this range (0 turns the boost off). */
export const MAX_REFERRAL_BOOST = 100;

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

/** The score an entry ranks by: lower is nearer the front. */
export function positionScore(joinSeq: number, boost: number, referrals: number): number {
  return joinSeq - boost * referrals;
}

/**
 * Each confirmed entry's position, from 1. Counted referrals move a referrer up whether or
 * not the referrer has confirmed; an unconfirmed referrer has no position until they do.
 * Equal scores go to the earlier join.
 */
export function rankEntries(entries: readonly RankedEntry[], boost: number): Map<string, number> {
  const referrals = new Map<string, number>();
  for (const e of entries) {
    if (e.counted && e.referredBy) {
      referrals.set(e.referredBy, (referrals.get(e.referredBy) ?? 0) + 1);
    }
  }
  const ranked = entries
    .filter((e) => e.confirmed)
    .map((e) => ({ e, score: positionScore(e.joinSeq, boost, referrals.get(e.id) ?? 0) }))
    .sort((a, b) => a.score - b.score || a.e.joinSeq - b.e.joinSeq);
  return new Map(ranked.map(({ e }, i) => [e.id, i + 1]));
}

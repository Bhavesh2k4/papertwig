import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { positionScore, type RankedEntry, rankEntries } from "./waitlist-position.ts";

const entry = (id: string, joinSeq: number, over: Partial<RankedEntry> = {}): RankedEntry => ({
  id,
  joinSeq,
  confirmed: true,
  referredBy: null,
  counted: false,
  ...over,
});

/** `n` confirmed, counted invitees of `referrer`, joined from `from` on. */
const invitees = (referrer: string, n: number, from: number) =>
  Array.from({ length: n }, (_, i) =>
    entry(`${referrer}-i${i}`, from + i, { referredBy: referrer, counted: true }),
  );

const order = (positions: Map<string, number>) =>
  [...positions].sort((a, b) => a[1] - b[1]).map(([id]) => id);

describe("rankEntries", () => {
  it("with no referrals is join order", () => {
    const ranked = rankEntries([entry("c", 3), entry("a", 1), entry("b", 2)], 5);
    expect(order(ranked)).toEqual(["a", "b", "c"]);
    expect(ranked.get("a")).toBe(1);
  });

  it("leaves out unconfirmed entries and closes the gap", () => {
    const ranked = rankEntries(
      [entry("a", 1), entry("b", 2, { confirmed: false }), entry("c", 3)],
      5,
    );
    expect(ranked.has("b")).toBe(false);
    expect(ranked.get("c")).toBe(2);
  });

  it("moves a referrer up by the boost for each counted referral", () => {
    // d joined 10th; two counted referrals at boost 5 give score 0, ahead of 1 to 9.
    const base = Array.from({ length: 9 }, (_, i) => entry(`e${i + 1}`, i + 1));
    const ranked = rankEntries([...base, entry("d", 10), ...invitees("d", 2, 11)], 5);
    expect(ranked.get("d")).toBe(1);
    expect(ranked.get("e1")).toBe(2);
  });

  it("breaks a tie in score by the earlier join", () => {
    // b: 6 - 5 = 1, the same score as a (1); a joined first.
    const ranked = rankEntries([entry("a", 1), ...invitees("b", 1, 2), entry("b", 6)], 5);
    expect(order(ranked).slice(0, 2)).toEqual(["a", "b"]);
    // c: 7 - 5 = 2, a tie with x, who joined 2nd and goes first.
    const two = rankEntries(
      [entry("a", 1), entry("x", 2), entry("c", 7), ...invitees("c", 1, 8)],
      5,
    );
    expect(order(two).slice(0, 3)).toEqual(["a", "x", "c"]);
  });

  it("does not count unconfirmed or uncounted invitees", () => {
    const ranked = rankEntries(
      [
        entry("a", 1),
        entry("b", 2),
        entry("r", 3),
        entry("u", 4, { referredBy: "r", confirmed: false }),
        entry("v", 5, { referredBy: "r", counted: false }), // self, disposable or repeat inbox
      ],
      5,
    );
    expect(ranked.get("r")).toBe(3);
  });

  it("boosts an unconfirmed referrer without placing them", () => {
    const ranked = rankEntries(
      [entry("a", 1), entry("r", 2, { confirmed: false }), ...invitees("r", 3, 3)],
      5,
    );
    expect(ranked.has("r")).toBe(false);
    const confirmed = rankEntries([entry("a", 1), entry("r", 2), ...invitees("r", 3, 3)], 5);
    expect(ranked.size + 1).toBe(confirmed.size);
    expect(confirmed.get("r")).toBe(1);
  });

  it("with boost 0 ignores referrals", () => {
    const ranked = rankEntries([entry("a", 1), entry("r", 2), ...invitees("r", 4, 3)], 0);
    expect(ranked.get("r")).toBe(2);
  });

  it("allows scores below zero, still in order", () => {
    expect(positionScore(3, 100, 2)).toBe(-197);
    const ranked = rankEntries(
      [entry("p", 1), ...invitees("p", 1, 2), entry("q", 50), ...invitees("q", 3, 51)],
      100,
    );
    // q: 50 - 300 = -250; p: 1 - 100 = -99.
    expect(order(ranked).slice(0, 2)).toEqual(["q", "p"]);
  });

  it("deleting an invitee takes their boost; deleting a referrer moves everyone behind up", () => {
    // r: 6 - 5 = 1, a tie with a, who joined first.
    const all = [
      entry("a", 1),
      entry("b", 2),
      entry("c", 3),
      entry("r", 6),
      ...invitees("r", 1, 7),
    ];
    expect(rankEntries(all, 5).get("r")).toBe(2);
    const withoutInvitee = all.filter((e) => e.id !== "r-i0");
    expect(rankEntries(withoutInvitee, 5).get("r")).toBe(4);
    // The referrer goes: their invitee's referred_by is cleared (the database's SET NULL).
    const withoutReferrer = all
      .filter((e) => e.id !== "r")
      .map((e) => (e.referredBy === "r" ? { ...e, referredBy: null } : e));
    const ranked = rankEntries(withoutReferrer, 5);
    expect(order(ranked)).toEqual(["a", "b", "c", "r-i0"]);
  });

  it("gives each confirmed entry one of 1..n, and is the same whatever the input order", () => {
    const entries = fc
      .uniqueArray(fc.integer({ min: 1, max: 500 }), { minLength: 1, maxLength: 60 })
      .chain((seqs) =>
        fc.tuple(
          ...seqs.map((seq) =>
            fc.record({
              id: fc.constant(`e${seq}`),
              joinSeq: fc.constant(seq),
              confirmed: fc.boolean(),
              referredBy: fc.option(fc.constantFrom(...seqs.map((s) => `e${s}`)), { nil: null }),
              counted: fc.boolean(),
            }),
          ),
        ),
      )
      // Counted only when confirmed and referred, never by oneself (the database's checks).
      .map((es) =>
        es.map((e) => {
          const referredBy = e.referredBy === e.id ? null : e.referredBy;
          return { ...e, referredBy, counted: e.counted && e.confirmed && referredBy !== null };
        }),
      );
    fc.assert(
      fc.property(entries, fc.integer({ min: 0, max: 100 }), (es, boost) => {
        const ranked = rankEntries(es, boost);
        const confirmed = es.filter((e) => e.confirmed).length;
        expect([...ranked.values()].sort((a, b) => a - b)).toEqual(
          Array.from({ length: confirmed }, (_, i) => i + 1),
        );
        expect(rankEntries([...es].reverse(), boost)).toEqual(ranked);
      }),
    );
  });
});

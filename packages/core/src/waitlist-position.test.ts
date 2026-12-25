import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type RankedEntry, rankEntries } from "./waitlist-position.ts";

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
  it("with no friends is join order", () => {
    const ranked = rankEntries([entry("c", 3), entry("a", 1), entry("b", 2)], "friends");
    expect(order(ranked)).toEqual(["a", "b", "c"]);
    expect(ranked.get("a")).toBe(1);
  });

  it("leaves out unconfirmed entries and closes the gap", () => {
    const ranked = rankEntries(
      [entry("a", 1), entry("b", 2, { confirmed: false }), entry("c", 3)],
      "friends",
    );
    expect(ranked.has("b")).toBe(false);
    expect(ranked.get("c")).toBe(2);
  });

  it("puts whoever brought the most friends first, then whoever joined first", () => {
    const all = [
      entry("a", 1),
      entry("b", 2),
      entry("one", 3),
      entry("two", 4),
      entry("also-one", 5),
      ...invitees("one", 1, 6),
      ...invitees("two", 2, 7),
      ...invitees("also-one", 1, 9),
    ];
    expect(order(rankEntries(all, "friends")).slice(0, 5)).toEqual([
      "two",
      "one",
      "also-one",
      "a",
      "b",
    ]);
  });

  it("first come, first served ignores friends", () => {
    const ranked = rankEntries([entry("a", 1), entry("r", 2), ...invitees("r", 4, 3)], "joined");
    expect(order(ranked)).toEqual(["a", "r", "r-i0", "r-i1", "r-i2", "r-i3"]);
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
      "friends",
    );
    expect(ranked.get("r")).toBe(3);
  });

  it("gives an unconfirmed referrer no place until they confirm", () => {
    const friends = invitees("r", 3, 3);
    const ranked = rankEntries(
      [entry("a", 1), entry("r", 2, { confirmed: false }), ...friends],
      "friends",
    );
    expect(ranked.has("r")).toBe(false);
    const confirmed = rankEntries([entry("a", 1), entry("r", 2), ...friends], "friends");
    expect(confirmed.get("r")).toBe(1);
  });

  it("without an invitee their referrer drops back; without the referrer the invitee stays", () => {
    const all = [entry("a", 1), entry("b", 2), entry("r", 6), ...invitees("r", 1, 7)];
    expect(rankEntries(all, "friends").get("r")).toBe(1);
    const withoutInvitee = all.filter((e) => e.id !== "r-i0");
    expect(rankEntries(withoutInvitee, "friends").get("r")).toBe(3);
    // The referrer goes: their invitee's referred_by is cleared (the database's SET NULL).
    const withoutReferrer = all
      .filter((e) => e.id !== "r")
      .map((e) => (e.referredBy === "r" ? { ...e, referredBy: null } : e));
    expect(order(rankEntries(withoutReferrer, "friends"))).toEqual(["a", "b", "r-i0"]);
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
      fc.property(entries, fc.constantFrom("friends", "joined"), (es, order) => {
        const ranked = rankEntries(es, order);
        const confirmed = es.filter((e) => e.confirmed).length;
        expect([...ranked.values()].sort((a, b) => a - b)).toEqual(
          Array.from({ length: confirmed }, (_, i) => i + 1),
        );
        expect(rankEntries([...es].reverse(), order)).toEqual(ranked);
        // Nobody is behind someone who brought fewer friends, or as many and joined later.
        const brought = (id: string) =>
          order === "joined" ? 0 : es.filter((e) => e.counted && e.referredBy === id).length;
        const line = es
          .filter((e) => e.confirmed)
          .sort((a, b) => (ranked.get(a.id) ?? 0) - (ranked.get(b.id) ?? 0));
        for (const [i, e] of line.entries()) {
          const next = line[i + 1];
          if (!next) continue;
          const more = brought(e.id) - brought(next.id);
          expect(more > 0 || (more === 0 && e.joinSeq < next.joinSeq)).toBe(true);
        }
      }),
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PLANS } from "./plans.ts";
import { type LockedMonth, nextRelease } from "./release.ts";

const FREE = PLANS.free.limits.responses;
const STARTER = PLANS.starter.limits.responses;

/** An account month by month, as storeSubmission and release.ts keep it. */
function account(limit: number | null) {
  const months: LockedMonth[] = [];
  return {
    months,
    limit,
    /** `n` responses come in during `period`; how many of them show at once. */
    arrive(period: string, n: number): number {
      let m = months.find((x) => x.period === period);
      if (!m) {
        m = { period, used: 0, locked: 0 };
        months.push(m);
      }
      const shown = this.limit === null ? n : Math.min(n, Math.max(0, this.limit - m.used));
      m.used += n;
      m.locked += n - shown;
      return shown;
    },
    /** Shows all that fits; how many, by the month they came in. */
    release(): Record<string, number> {
      const shown: Record<string, number> = {};
      for (;;) {
        const step = nextRelease(this.limit, months);
        if (!step) return shown;
        const m = months.find((x) => x.period === step.period);
        if (!m) throw new Error("no month");
        m.locked -= step.count;
        expect(m.locked).toBeGreaterThanOrEqual(0);
        shown[step.period] = (shown[step.period] ?? 0) + step.count;
      }
    },
  };
}

describe("nextRelease", () => {
  it("has nothing to do without locked responses, or in the month that locked them", () => {
    const a = account(FREE);
    expect(a.arrive("2026-12", 400)).toBe(400);
    expect(a.release()).toEqual({});
    expect(a.arrive("2026-12", 900)).toBe(600);
    expect(a.release()).toEqual({});
  });

  it("keeps 2,000 of 3,000 locked month after month on Free, and each new month whole", () => {
    const a = account(FREE);
    expect(a.arrive("2026-12", 3_000)).toBe(1_000);
    expect(a.arrive("2027-01", 3_000)).toBe(1_000);
    expect(a.release()).toEqual({});
    expect(a.months.map((m) => m.locked)).toEqual([2_000, 2_000]);
  });

  it("shows every month's after an upgrade, at no cost to this one", () => {
    const a = account(FREE);
    a.arrive("2026-11", 3_000);
    expect(a.arrive("2026-12", 1_200)).toBe(1_000);
    a.limit = STARTER;
    expect(a.release()).toEqual({ "2026-11": 2_000, "2026-12": 200 });
    expect(a.arrive("2026-12", 9_000)).toBe(8_800);
  });

  it("past even the new plan's limit, the rest of that month waits for the next upgrade", () => {
    const a = account(FREE);
    expect(a.arrive("2026-11", 20_000)).toBe(FREE);
    a.limit = STARTER;
    expect(a.release()).toEqual({ "2026-11": STARTER - FREE });
    a.limit = null;
    expect(a.release()).toEqual({ "2026-11": 10_000 });
  });

  it("a plan that locks none shows them all, however many", () => {
    const a = account(STARTER);
    a.arrive("2026-11", 35_000);
    a.limit = null;
    expect(a.release()).toEqual({ "2026-11": 25_000 });
    expect(a.arrive("2026-12", 60_000)).toBe(60_000);
  });

  it("after a downgrade unlocks nothing more", () => {
    const a = account(STARTER);
    expect(a.arrive("2026-11", 12_000)).toBe(10_000);
    a.limit = FREE;
    expect(a.release()).toEqual({});
  });

  it("is oldest month first, whatever order the months come in", () => {
    const months = [
      { period: "2026-12", used: 1_500, locked: 500 },
      { period: "2026-10", used: 1_100, locked: 100 },
      { period: "2026-11", used: 1_200, locked: 200 },
    ];
    expect(nextRelease(STARTER, months)).toEqual({ period: "2026-10", count: 100 });
  });

  // A response restored from Spam counts in the month it was restored, not the one it came in.
  it("copes with more locked than its month counted", () => {
    const months = [{ period: "2026-11", used: 0, locked: 3 }];
    expect(nextRelease(1, months)).toEqual({ period: "2026-11", count: 1 });
  });

  it("never shows more than a month's highest limit, and loses none, whatever comes in", () => {
    const limits = fc.option(fc.integer({ min: 0, max: 80 }), { nil: null });
    fc.assert(
      fc.property(
        limits,
        fc.array(
          fc.record({
            month: fc.integer({ min: 1, max: 9 }),
            come: fc.integer({ min: 0, max: 120 }),
            limit: fc.option(limits, { nil: undefined }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (limit, steps) => {
          const a = account(limit);
          let came = 0;
          let shown = 0;
          let highest = limit ?? Number.POSITIVE_INFINITY;
          for (const s of [...steps].sort((x, y) => x.month - y.month)) {
            shown += a.arrive(`2030-0${s.month}`, s.come);
            came += s.come;
            if (s.limit !== undefined) {
              a.limit = s.limit;
              highest = Math.max(highest, s.limit ?? Number.POSITIVE_INFINITY);
            }
            shown += Object.values(a.release()).reduce((x, y) => x + y, 0);
            expect(a.release()).toEqual({});
          }
          expect(shown + a.months.reduce((n, m) => n + m.locked, 0)).toBe(came);
          for (const m of a.months) expect(m.used - m.locked).toBeLessThanOrEqual(highest);
        },
      ),
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PLANS } from "./plans.ts";
import { type HiddenMonth, nextRelease, RETURNED_SHARE } from "./release.ts";

const FREE = PLANS.free.limits.responses;
const STARTER = PLANS.starter.limits.responses;
const PRO = PLANS.pro.limits.responses;

/** An account month by month, as storeSubmission and release.ts keep it. */
function account(limit: number, monthly = false) {
  const months: HiddenMonth[] = [];
  let returned = 0;
  let period = "";
  const now = () => {
    const m = months.find((x) => x.period === period);
    if (!m) throw new Error("no month");
    return m;
  };
  return {
    months,
    limit,
    monthly,
    start(name: string) {
      period = name;
      returned = 0;
      months.push({ period, used: 0, hidden: 0 });
    },
    /** `n` responses come in; how many of them show at once. */
    arrive(n: number): number {
      const m = now();
      const shown = Math.min(n, Math.max(0, this.limit - m.used));
      m.used += n;
      m.hidden += n - shown;
      return shown;
    },
    /** Shows all that fits; how many, by the month they came in. */
    release(): Record<string, number> {
      const shown: Record<string, number> = {};
      for (;;) {
        const step = nextRelease({
          limit: this.limit,
          monthly: this.monthly,
          period,
          used: now().used,
          returned,
          months,
        });
        if (!step) return shown;
        let left = step.count;
        const from = months.filter((m) =>
          step.kind === "own" ? m.period === step.period : m.period < period,
        );
        for (const m of from) {
          const n = Math.min(left, m.hidden);
          if (n === 0) continue;
          m.hidden -= n;
          left -= n;
          shown[m.period] = (shown[m.period] ?? 0) + n;
        }
        expect(left).toBe(0);
        if (step.kind === "returned") {
          now().used += step.count;
          returned += step.count;
        }
      }
    },
  };
}

describe("nextRelease", () => {
  it("has nothing to do without hidden responses, or in the month that hid them", () => {
    const a = account(FREE);
    a.start("2026-12");
    expect(a.arrive(400)).toBe(400);
    expect(a.release()).toEqual({});
    expect(a.arrive(900)).toBe(600);
    expect(a.release()).toEqual({});
  });

  it("keeps 2,000 of 3,000 locked month after month on Free, and each new month whole", () => {
    const a = account(FREE);
    a.start("2026-12");
    expect(a.arrive(3_000)).toBe(1_000);
    a.start("2027-01");
    expect(a.release()).toEqual({});
    expect(a.arrive(3_000)).toBe(1_000);
    expect(a.months.map((m) => m.hidden)).toEqual([2_000, 2_000]);
  });

  it("shows them all at once after an upgrade, at no cost to the month", () => {
    const a = account(FREE);
    a.start("2026-12");
    a.arrive(3_000);
    a.limit = STARTER;
    expect(a.release()).toEqual({ "2026-12": 2_000 });
    expect(a.arrive(8_000)).toBe(7_000);
  });

  it("after an upgrade also shows what earlier months locked, at no cost to this one", () => {
    const a = account(FREE);
    a.start("2026-11");
    a.arrive(3_000);
    a.start("2026-12");
    expect(a.arrive(1_200)).toBe(1_000);
    a.limit = STARTER;
    expect(a.release()).toEqual({ "2026-11": 2_000, "2026-12": 200 });
    expect(a.arrive(9_000)).toBe(8_800);
  });

  it("past even the new plan's limit, the rest of that month waits for the next upgrade", () => {
    const a = account(FREE);
    a.start("2026-11");
    expect(a.arrive(20_000)).toBe(FREE);
    a.start("2026-12");
    a.limit = STARTER;
    expect(a.release()).toEqual({ "2026-11": STARTER - FREE });
    a.limit = PRO;
    a.monthly = true;
    expect(a.release()).toEqual({ "2026-11": 10_000 });
  });

  it("after a downgrade unlocks nothing more", () => {
    const a = account(STARTER);
    a.start("2026-11");
    expect(a.arrive(12_000)).toBe(10_000);
    a.start("2026-12");
    a.limit = FREE;
    expect(a.release()).toEqual({});
  });

  it("on the largest plan a new month unlocks them, with half of it at most", () => {
    const a = account(PRO, true);
    a.start("2026-11");
    expect(a.arrive(180_000)).toBe(PRO);
    a.start("2026-12");
    expect(a.release()).toEqual({ "2026-11": PRO * RETURNED_SHARE });
    expect(a.arrive(60_000)).toBe(50_000);
    expect(a.release()).toEqual({});
    a.start("2027-01");
    expect(a.release()).toEqual({ "2026-11": 30_000, "2026-12": 10_000 });
    expect(a.arrive(70_000)).toBe(60_000);
  });

  it("then takes only the room new responses left, and none once the month is full", () => {
    const months = [{ period: "2026-11", used: 3_000, hidden: 2_000 }];
    const now = { limit: 1_000, monthly: true, period: "2026-12", returned: 0, months };
    expect(nextRelease({ ...now, used: 800 })).toEqual({
      kind: "returned",
      period: "2026-12",
      count: 200,
    });
    expect(nextRelease({ ...now, used: 800, monthly: false })).toBeNull();
    expect(nextRelease({ ...now, used: 1_000 })).toBeNull();
    expect(nextRelease({ ...now, used: 1_200 })).toBeNull();
  });

  it("is oldest month first, whatever order the months come in", () => {
    const months = [
      { period: "2026-12", used: 1_500, hidden: 500 },
      { period: "2026-10", used: 1_100, hidden: 100 },
      { period: "2026-11", used: 1_200, hidden: 200 },
    ];
    expect(
      nextRelease({
        limit: STARTER,
        monthly: false,
        period: "2026-12",
        used: 1_500,
        returned: 0,
        months,
      }),
    ).toEqual({ kind: "own", period: "2026-10", count: 100 });
  });

  // A response restored from Spam counts in the month it was restored, not the one it came in.
  it("copes with more hidden than its month counted", () => {
    const months = [{ period: "2026-11", used: 0, hidden: 3 }];
    expect(
      nextRelease({ limit: 1, monthly: true, period: "2026-12", used: 0, returned: 0, months }),
    ).toEqual({
      kind: "own",
      period: "2026-11",
      count: 1,
    });
  });

  it("never shows more than a month's limit, and loses none, whatever comes in", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 40 }),
        fc.boolean(),
        fc.array(
          fc.record({
            before: fc.integer({ min: 0, max: 120 }),
            after: fc.integer({ min: 0, max: 120 }),
            limit: fc.option(fc.integer({ min: 0, max: 80 }), { nil: undefined }),
          }),
          { minLength: 1, maxLength: 12 },
        ),
        (limit, monthly, months) => {
          const a = account(limit, monthly);
          let came = 0;
          let shown = 0;
          let highest = limit;
          months.forEach((m, i) => {
            a.start(`20${30 + Math.floor(i / 9)}-0${1 + (i % 9)}`);
            const old = () => a.months.slice(0, -1).reduce((n, x) => n + x.hidden, 0);
            const first = a.release();
            shown += Object.values(first).reduce((x, y) => x + y, 0) + a.arrive(m.before);
            if (m.limit !== undefined) {
              a.limit = m.limit;
              highest = Math.max(highest, m.limit);
            }
            const more = a.release();
            shown += Object.values(more).reduce((x, y) => x + y, 0) + a.arrive(m.after);
            came += m.before + m.after;
            expect(a.release()).toEqual({});
            // Old ones are still waiting only when they had their share, or new ones filled it.
            if (monthly && old() > 0)
              expect(a.months.at(-1)?.used).toBeGreaterThanOrEqual(Math.floor(a.limit / 2));
          });
          const hidden = a.months.reduce((n, m) => n + m.hidden, 0);
          expect(shown + hidden).toBe(came);
          // Each month shows at most its limit of its own, and gives back half of one.
          const most = highest + Math.floor(highest * RETURNED_SHARE);
          expect(shown).toBeLessThanOrEqual(most * months.length);
        },
      ),
    );
  });
});

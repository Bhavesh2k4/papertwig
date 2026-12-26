import { ROLLUP_MINUTE } from "@papertwig/core/form-events";
import { describe, expect, it } from "vitest";
import {
  CHECK_MINUTE,
  DEFAULT_CHECK_EVERY,
  isCheckRun,
  isHourlyRun,
  parseCheckEvery,
  parseEmailCount,
  wakeDelays,
} from "./schedule.ts";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 10, minute));
const runsIn = (every: number) =>
  Array.from({ length: 60 }, (_, m) => m).filter((m) => isCheckRun(at(m), every));

describe("CHECK_EVERY_MINUTES", () => {
  it("is an hour unless set, and only takes whole minutes that divide an hour", () => {
    expect(parseCheckEvery(undefined)).toBe(DEFAULT_CHECK_EVERY);
    expect(parseCheckEvery("")).toBe(60);
    expect(parseCheckEvery(" 10 ")).toBe(10);
    expect(parseCheckEvery("1")).toBe(1);
    for (const bad of ["0", "7", "90", "-5", "2.5", "ten", "1e1x"]) {
      expect(parseCheckEvery(bad), bad).toBeNull();
    }
  });
});

describe("HELD_EMAILS_PER_HOUR and INVITE_EMAILS_PER_DAY", () => {
  it("takes whole numbers up to 1000, none included, and nothing else", () => {
    expect(parseEmailCount("2")).toBe(2);
    expect(parseEmailCount("0")).toBe(0);
    expect(parseEmailCount("1000")).toBe(1000);
    for (const bad of [undefined, "", "1001", "-1", "2.5", "two", " 2"]) {
      expect(parseEmailCount(bad), String(bad)).toBeNull();
    }
  });
});

describe("check runs", () => {
  it("run once an hour by default, in the analytics rollup's minute", () => {
    expect(CHECK_MINUTE).toBe(ROLLUP_MINUTE);
    expect(runsIn(60)).toEqual([CHECK_MINUTE]);
  });

  it("run every few minutes when set lower, always including that minute", () => {
    expect(runsIn(10)).toEqual([7, 17, 27, 37, 47, 57]);
    expect(runsIn(15)).toEqual([7, 22, 37, 52]);
    expect(runsIn(1)).toHaveLength(60);
    for (const every of [1, 5, 10, 30, 60]) expect(runsIn(every)).toContain(CHECK_MINUTE);
  });

  it("do the hourly-only work once an hour", () => {
    const hourly = Array.from({ length: 60 }, (_, m) => m).filter((m) => isHourlyRun(at(m)));
    expect(hourly).toEqual([CHECK_MINUTE]);
  });
});

describe("wake-ups for webhook retries", () => {
  const now = new Date("2026-12-18T10:00:30Z");
  const later = (ms: number) => new Date(now.getTime() + ms);

  it("rounds up to whole minutes, one wake-up per minute", () => {
    expect(wakeDelays([later(60_000), later(59_000), later(5 * 60_000)], now)).toEqual([60, 300]);
  });

  it("wakes at once for a time already past, and never past 24 hours", () => {
    expect(wakeDelays([later(-5_000)], now)).toEqual([1]);
    expect(wakeDelays([later(30 * 3600_000)], now)).toEqual([24 * 3600]);
    expect(wakeDelays([], now)).toEqual([]);
  });
});

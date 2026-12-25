import { describe, expect, it } from "vitest";
import {
  chartTop,
  countFigure,
  figureChange,
  formFigures,
  lastDays,
  projectOverview,
  visitFigures,
} from "./overview.ts";

const now = new Date("2026-12-24T01:30:00Z");
const forms = [
  { id: "w", name: "Waitlist", waitlist: true, live: true },
  { id: "s", name: "Survey", waitlist: false, live: true },
  { id: "d", name: "Draft", waitlist: false, live: false },
];
const none = { responses: [], visits: [], ideas: [], testimonials: [] };

describe("lastDays", () => {
  it("ends today in UTC, across a month and a year", () => {
    expect(lastDays(now, 3)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24"]);
    expect(lastDays(new Date("2027-01-01T00:00:00Z"), 2)).toEqual(["2026-12-31", "2027-01-01"]);
  });
});

describe("projectOverview", () => {
  const o = projectOverview({
    now,
    days: 7,
    forms,
    responses: [
      { formId: "w", day: "2026-12-24", n: 3 },
      { formId: "s", day: "2026-12-24", n: 2 },
      { formId: "s", day: "2026-12-18", n: 1 }, // the first day shown
      { formId: "w", day: "2026-12-17", n: 4 }, // the last day before it
      { formId: "w", day: "2026-12-10", n: 50 }, // older than both periods
    ],
    visits: [
      { formId: "w", day: "2026-12-24", views: 10, starts: 6, completions: 3 },
      { formId: "s", day: "2026-12-24", views: 8, starts: 2, completions: 3 },
      { formId: "w", day: "2026-12-11", views: 5, starts: 4, completions: 1 },
    ],
    ideas: [{ day: "2026-12-20", n: 2 }],
    testimonials: [{ day: "2026-12-12", n: 1 }],
  });

  it("counts the days shown and the same number before, and nothing older", () => {
    expect(o.dates).toHaveLength(7);
    expect(o.dates[0]).toBe("2026-12-18");
    expect(o.responses).toEqual({
      now: 6,
      before: 4,
      days: [1, 0, 0, 0, 0, 0, 5],
      previous: [0, 0, 0, 0, 0, 0, 4],
    });
    expect([o.visits.now, o.visits.before]).toEqual([18, 5]);
    expect([o.ideas.now, o.ideas.before]).toEqual([2, 0]);
    expect([o.testimonials.now, o.testimonials.before]).toEqual([0, 1]);
  });

  it("splits responses into forms and the waitlist, which add up to the total", () => {
    expect(o.forms.now).toBe(3);
    expect(o.waitlist.now).toBe(3);
    expect(o.dates.map((_, i) => (o.forms.days[i] ?? 0) + (o.waitlist.days[i] ?? 0))).toEqual(
      o.responses.days,
    );
    expect([o.forms.before, o.waitlist.before]).toEqual([0, 4]);
  });

  it("works out the completion rate from starts: null on a day with none", () => {
    expect([o.completion.now, o.completion.before]).toEqual([75, 25]);
    expect(o.completion.days).toEqual([null, null, null, null, null, null, 75]);
  });

  it("lists live or used forms, most responses first; a rate is at most 100", () => {
    expect(o.rows.map((r) => [r.name, r.visits, r.responses, r.completion])).toEqual([
      ["Waitlist", 10, 3, 50], // the same responses: more visits first
      ["Survey", 8, 3, 100], // three completions out of two starts: skewed by blocked events
    ]);
  });

  it("is all zeros, with no rate, for a project with nothing", () => {
    const empty = projectOverview({ now, days: 30, forms: [], ...none });
    expect([empty.visits.now, empty.responses.now, empty.completion.now]).toEqual([0, 0, null]);
    expect(empty.rows).toEqual([]);
  });
});

describe("countFigure", () => {
  it("adds up both periods and leaves out older days", () => {
    const rows = [
      { day: "2026-12-24", n: 2 },
      { day: "2026-12-22", n: 1 },
      { day: "2026-12-21", n: 4 },
      { day: "2026-12-18", n: 9 },
    ];
    expect(countFigure(now, 3, rows)).toEqual({
      now: 3,
      before: 4,
      days: [1, 0, 2],
      previous: [0, 0, 4],
    });
  });
});

describe("formFigures", () => {
  it("counts one form only, and only the last days' visits", () => {
    const visit = { views: 10, starts: 4, completions: 3 };
    const data = {
      responses: [
        { formId: "a", day: "2026-12-24", n: 2 },
        { formId: "a", day: "2026-12-21", n: 1 },
        { formId: "b", day: "2026-12-24", n: 9 },
      ],
      visits: [
        { formId: "a", day: "2026-12-23", ...visit },
        { formId: "a", day: "2026-12-21", ...visit },
        { formId: "b", day: "2026-12-23", ...visit },
      ],
    };
    expect(formFigures(now, 3, "a", data)).toEqual({
      responses: { now: 2, before: 1, days: [0, 0, 2], previous: [0, 0, 1] },
      visits: 10,
      completion: 75,
    });
    expect(formFigures(now, 3, "c", data).completion).toBeNull();
  });
});

describe("visitFigures", () => {
  it("counts each number per day, beside the days before", () => {
    const now = new Date("2026-12-14T10:00:00Z");
    const day = (day: string, views: number, starts: number, completions: number) => ({
      day,
      views,
      starts,
      completions,
    });
    const f = visitFigures(now, 2, [
      day("2026-12-10", 99, 99, 99), // before both periods
      day("2026-12-11", 4, 2, 1),
      day("2026-12-13", 6, 5, 3),
      day("2026-12-14", 1, 0, 0),
    ]);
    expect(f.visits).toEqual({ now: 7, before: 4, days: [6, 1], previous: [4, 0] });
    expect(f.started).toMatchObject({ now: 5, before: 2 });
    expect(f.finished).toMatchObject({ now: 3, before: 1 });
  });
});

describe("figureChange", () => {
  it("is in percent, and null with nothing to compare", () => {
    expect(figureChange({ now: 15, before: 10 })).toBe(50);
    expect(figureChange({ now: 0, before: 10 })).toBe(-100);
    expect(figureChange({ now: 5, before: 0 })).toBeNull();
    expect(figureChange({ now: null, before: 73 })).toBeNull();
  });

  it("is the difference for a share", () => {
    expect(figureChange({ now: 72, before: 69 }, true)).toBe(3);
    expect(figureChange({ now: 0, before: 40 }, true)).toBe(-40);
    expect(figureChange({ now: 72, before: null }, true)).toBeNull();
  });
});

describe("chartTop", () => {
  it("covers the value with a round number whose half is whole", () => {
    expect([0, 1, 3, 9, 11, 22, 49, 100, 101, 1493].map(chartTop)).toEqual([
      2, 2, 4, 10, 16, 30, 50, 100, 160, 1600,
    ]);
    for (let n = 0; n < 3000; n++) {
      const top = chartTop(n);
      expect(top).toBeGreaterThanOrEqual(n);
      expect(Number.isInteger(top / 2)).toBe(true);
    }
  });
});

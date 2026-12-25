import { describe, expect, it } from "vitest";
import {
  analyticsRange,
  dailyStats,
  eventDataPoints,
  FormEventBody,
  formFunnel,
  mostLeft,
  ROLLUP_PAGE_ROWS,
  rangeStart,
  readQuestionCounts,
  rollupQuery,
  rollupWindow,
  type StatsDay,
  wallViewPoint,
} from "./form-events.ts";

const WS = "ws_one";
const FORM = "0193b0a0-0000-7000-8000-000000000001";
const WALL = "0193b0a0-0000-7000-8000-0000000000aa";

describe("FormEventBody", () => {
  it("takes view and start without questions, seen and passed with them", () => {
    expect(FormEventBody.safeParse({ form: "signup", kind: "view" }).success).toBe(true);
    expect(FormEventBody.safeParse({ form: "signup", kind: "start" }).success).toBe(true);
    expect(
      FormEventBody.safeParse({ form: "signup", kind: "seen", questions: ["q1", "q2"] }).success,
    ).toBe(true);
    expect(
      FormEventBody.safeParse({ form: "signup", kind: "passed", questions: ["q1"] }).success,
    ).toBe(true);
  });

  it("refuses a workspace or form id, unknown kinds and extra fields", () => {
    for (const body of [
      { form: "signup", kind: "view", workspaceId: WS },
      { form: "signup", kind: "view", formId: FORM },
      { form: "signup", kind: "complete" },
      { form: "signup", kind: "click" },
      { form: "signup", kind: "view", questions: ["q1"] },
      { form: "signup", kind: "seen" },
      { form: "signup", kind: "seen", questions: [] },
      { kind: "view" },
      null,
      "view",
    ]) {
      expect(FormEventBody.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });

  it("refuses bad slugs and question ids, and more than 100 questions", () => {
    for (const form of ["", "Sign Up", "../x", "a".repeat(61), "-x"]) {
      expect(FormEventBody.safeParse({ form, kind: "view" }).success, form).toBe(false);
    }
    for (const q of ["", "Q1", "__proto__", "constructor", "a".repeat(33), "a b", "<x>"]) {
      expect(FormEventBody.safeParse({ form: "f", kind: "seen", questions: [q] }).success, q).toBe(
        false,
      );
    }
    const many = Array.from({ length: 101 }, (_, i) => `q${i}`);
    expect(FormEventBody.safeParse({ form: "f", kind: "seen", questions: many }).success).toBe(
      false,
    );
    expect(
      FormEventBody.safeParse({ form: "f", kind: "seen", questions: many.slice(0, 100) }).success,
    ).toBe(true);
  });
});

describe("FormEventBody for a wall (exit gate)", () => {
  it("takes a wall's view only, by its slug, and never a wall with a form or an id", () => {
    expect(FormEventBody.safeParse({ wall: "home", kind: "view" }).success).toBe(true);
    for (const body of [
      { wall: "home", kind: "start" },
      { wall: "home", kind: "seen", questions: ["q1"] },
      { wall: "home", form: "signup", kind: "view" },
      { wall: "home", kind: "view", wallId: WALL },
      { wall: "Home!", kind: "view" },
      { wall: "a".repeat(41), kind: "view" },
    ]) {
      expect(FormEventBody.safeParse(body).success, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("eventDataPoints", () => {
  it("writes ids only: the form as index, workspace, form, kind and question as blobs", () => {
    expect(eventDataPoints(WS, FORM, "view")).toEqual([
      { indexes: [FORM], blobs: [WS, FORM, "view", "", "form"], doubles: [1] },
    ]);
    expect(eventDataPoints(WS, FORM, "complete")).toEqual([
      { indexes: [FORM], blobs: [WS, FORM, "complete", "", "form"], doubles: [1] },
    ]);
  });

  it("writes one point per question for seen and passed", () => {
    const points = eventDataPoints(WS, FORM, "seen", ["a", "b"]);
    expect(points.map((p) => p.blobs)).toEqual([
      [WS, FORM, "seen", "a", "form"],
      [WS, FORM, "seen", "b", "form"],
    ]);
    expect(eventDataPoints(WS, FORM, "passed", [])).toEqual([]);
  });

  it("writes a wall's view with the wall as index and `wall` as the fifth blob (exit gate)", () => {
    expect(wallViewPoint(WS, WALL)).toEqual({
      indexes: [WALL],
      blobs: [WS, WALL, "view", "", "wall"],
      doubles: [1],
    });
  });
});

describe("rollup", () => {
  it("covers yesterday and today so far, in UTC", () => {
    const now = new Date("2026-12-14T00:07:00Z");
    const w = rollupWindow(now);
    expect(w.since.toISOString()).toBe("2026-12-13T00:00:00.000Z");
    expect(w.until).toBe(now);
  });

  it("puts the window in parameters and pages by a fixed size", () => {
    const window = rollupWindow(new Date("2026-12-14T10:07:00Z"));
    const q = rollupQuery("papertwig_form_events", window, 2);
    expect(q.params).toEqual({
      since: "2026-12-13T00:00:00.000Z",
      until: "2026-12-14T10:07:00.000Z",
    });
    expect(q.query).toContain("FROM events.analyticsEngine.papertwig_form_events");
    expect(q.query).toContain("timestamp >= $since AND timestamp < $until");
    expect(q.query).toContain(`LIMIT ${ROLLUP_PAGE_ROWS} OFFSET ${2 * ROLLUP_PAGE_ROWS}`);
    expect(q.query).not.toMatch(/accountTag|FORMAT/);
  });

  it("never renames a column: the SQL API drops an aliased blob and refuses the alias", () => {
    const q = rollupQuery("papertwig_form_events", rollupWindow(new Date()), 0).query;
    expect(q).not.toMatch(/\bblob\d+\s+AS\b/i);
    expect(q).toContain(
      "SELECT toDate(timestamp) AS day, blob1, blob2, blob3, blob4, blob5, COUNT(*) AS n",
    );
    expect(q).toContain("GROUP BY day, blob1, blob2, blob3, blob4, blob5");
  });

  it("reads a row exactly as the SQL API sent it on preview", () => {
    // From `cf sql query` on the preview dataset, 2026-12-14 (counts come as strings).
    const sent = {
      blob1: WS,
      blob2: FORM,
      blob3: "seen",
      blob4: "q1",
      day: "2026-12-14",
      n: "2",
    };
    expect(dailyStats([sent]).stats).toEqual([
      {
        workspaceId: WS,
        formId: FORM,
        day: "2026-12-14",
        views: 0,
        starts: 0,
        completions: 0,
        questions: { q1: { seen: 2, passed: 0 } },
      },
    ]);
  });

  it("refuses a dataset name that could change the SQL, and a bad page", () => {
    const window = rollupWindow(new Date());
    for (const name of ["", "x; DROP", "a-b", "a.b", 'a"', "A", "1abc", "a".repeat(65)]) {
      expect(() => rollupQuery(name, window, 0), name).toThrow();
    }
    expect(() => rollupQuery("events", window, -1)).toThrow();
    expect(() => rollupQuery("events", window, 1.5)).toThrow();
  });
});

// Columns as the SQL API names them: blobs by position, only expressions aliased.
const row = (kind: string, n: number | string, question = "", day = "2026-12-13") => ({
  day,
  blob1: WS,
  blob2: FORM,
  blob3: kind,
  blob4: question,
  n,
});

describe("dailyStats", () => {
  it("adds a form's rows for a day into one entry", () => {
    const { stats, dropped } = dailyStats([
      row("view", 10),
      row("start", 6),
      row("complete", "3"),
      row("seen", 6, "q1"),
      row("passed", 5, "q1"),
      row("seen", 5, "q2"),
      row("passed", 3.4, "q2"),
      row("view", 2, "", "2026-12-14 00:00:00"),
    ]);
    expect(dropped).toBe(0);
    expect(stats).toEqual([
      {
        workspaceId: WS,
        formId: FORM,
        day: "2026-12-13",
        views: 10,
        starts: 6,
        completions: 3,
        questions: { q1: { seen: 6, passed: 5 }, q2: { seen: 5, passed: 3 } },
      },
      {
        workspaceId: WS,
        formId: FORM,
        day: "2026-12-14",
        views: 2,
        starts: 0,
        completions: 0,
        questions: {},
      },
    ]);
  });

  it("drops rows of the wrong shape instead of storing them", () => {
    const { stats, dropped } = dailyStats([
      row("click", 1),
      row("view", -1),
      row("view", "many"),
      row("seen", 1, "__proto__"),
      row("seen", 1, ""),
      { ...row("view", 1), blob2: "not-a-uuid" },
      { ...row("view", 1), day: "yesterday" },
      { ...row("view", 1), blob1: "" },
      null,
      row("view", 4),
    ]);
    expect(dropped).toBe(9);
    expect(stats).toHaveLength(1);
    expect(stats[0]?.views).toBe(4);
  });

  it("reads points from before walls (no fifth blob, or an empty one) as forms", () => {
    const { stats, walls } = dailyStats([row("view", 2), { ...row("view", 3), blob5: "" }]);
    expect(stats.map((s) => s.views)).toEqual([5]);
    expect(walls).toEqual([]);
  });

  it("adds a wall's views by day apart from forms, and drops a wall row that is not a view", () => {
    const wall = (n: number, over: Record<string, string> = {}) => ({
      ...row("view", n),
      blob2: WALL,
      blob5: "wall",
      ...over,
    });
    const { stats, walls, dropped } = dailyStats([
      wall(4),
      wall(3.4),
      wall(1, { day: "2026-12-14" }),
      { ...row("view", 7), blob5: "form" },
      wall(1, { blob3: "start" }),
      wall(1, { blob3: "seen", blob4: "q1" }),
      wall(1, { blob5: "board" }),
    ]);
    expect(walls).toEqual([
      { workspaceId: WS, wallId: WALL, day: "2026-12-13", views: 7 },
      { workspaceId: WS, wallId: WALL, day: "2026-12-14", views: 1 },
    ]);
    expect(stats.map((s) => [s.formId, s.views])).toEqual([[FORM, 7]]);
    expect(dropped).toBe(3);
  });
});

describe("report", () => {
  const def = {
    questions: [
      { id: "q1", label: "Your name" },
      { id: "q2", label: "  " },
      { id: "q3", label: "Never reached" },
    ],
  } as unknown as Parameters<typeof formFunnel>[0];
  const day = (over: Partial<StatsDay>): StatsDay => ({
    views: 0,
    starts: 0,
    completions: 0,
    questions: {},
    ...over,
  });

  it("totals the days, keeps the live order and marks removed questions", () => {
    const f = formFunnel(def, [
      day({ views: 10, starts: 8, completions: 4, questions: { q1: { seen: 8, passed: 7 } } }),
      day({
        views: 5,
        starts: 2,
        completions: 1,
        questions: {
          q1: { seen: 2, passed: 2 },
          q2: { seen: 9, passed: 5 },
          old: { seen: 3, passed: 1 },
        },
      }),
    ]);
    expect([f.views, f.starts, f.completions]).toEqual([15, 10, 5]);
    expect(f.completionRate).toBe(0.5);
    expect(f.questions.map((q) => [q.id, q.label, q.removed])).toEqual([
      ["q1", "Your name", false],
      ["q2", "Untitled question", false],
      ["q3", "Never reached", false],
      ["old", "Removed question", true],
    ]);
    expect(f.questions[0]).toMatchObject({ seen: 10, passed: 9, dropOff: 1, dropOffRate: 0.1 });
    expect(f.questions[2]).toMatchObject({ seen: 0, dropOff: 0, dropOffRate: null });
  });

  it("never shows a negative drop-off or a rate over 100%", () => {
    const f = formFunnel(def, [
      day({ starts: 2, completions: 5, questions: { q1: { seen: 1, passed: 4 } } }),
    ]);
    expect(f.completionRate).toBe(1);
    expect(f.questions[0]).toMatchObject({ dropOff: 0, dropOffRate: 0 });
  });

  it("has no rate without starts, and works with no live version", () => {
    const f = formFunnel(null, [day({ views: 3, questions: { q1: { seen: 1, passed: 0 } } })]);
    expect(f.completionRate).toBeNull();
    expect(f.questions).toEqual([
      {
        id: "q1",
        label: "Removed question",
        removed: true,
        seen: 1,
        passed: 0,
        dropOff: 1,
        dropOffRate: 1,
      },
    ]);
    expect(formFunnel(def, []).views).toBe(0);
  });

  it("points out where most people left, a third of the questions at most", () => {
    const left = (id: string, dropOff: number, removed = false) => ({
      id,
      label: id,
      removed,
      seen: 100,
      passed: 100 - dropOff,
      dropOff,
      dropOffRate: dropOff / 100,
    });
    expect([...mostLeft([left("a", 2), left("b", 9), left("old", 50, true)])]).toEqual(["b"]);
    expect([...mostLeft([left("a", 0), left("b", 0)])]).toEqual([]);
    const long = Array.from({ length: 20 }, (_, i) => left(`q${i}`, i));
    expect([...mostLeft(long)]).toEqual(["q19", "q18", "q17"]);
    expect([...mostLeft([])]).toEqual([]);
  });

  it("reads stored question counts defensively", () => {
    expect(readQuestionCounts({ q1: { seen: 2, passed: 1 } })).toEqual({
      q1: { seen: 2, passed: 1 },
    });
    expect(readQuestionCounts({ q1: { seen: -1, passed: "x" } })).toEqual({
      q1: { seen: 0, passed: 0 },
    });
    const hostile = JSON.parse('{"__proto__": {"seen": 1}, "Bad": {"seen": 1}, "q2": null}');
    expect(readQuestionCounts(hostile)).toEqual({});
    for (const v of [null, [], "x", 3]) expect(readQuestionCounts(v)).toEqual({});
  });

  it("offers 7, 30 or 90 days, 30 by default, counted in UTC with today", () => {
    expect(analyticsRange("7")).toBe(7);
    expect(analyticsRange("90")).toBe(90);
    for (const v of [undefined, "", "14", "7 ", ["7"], 7]) expect(analyticsRange(v)).toBe(30);
    const now = new Date("2026-12-14T23:59:00Z");
    expect(rangeStart(now, 7)).toBe("2026-12-08");
    expect(rangeStart(now, 30)).toBe("2026-11-15");
  });
});

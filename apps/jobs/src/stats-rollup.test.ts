import { ROLLUP_MAX_PAGES, ROLLUP_PAGE_ROWS } from "@papertwig/core/form-events";
import { describe, expect, it, type Mock, vi } from "vitest";
import { type RollupDeps, rollUpFormStats } from "./stats-rollup.ts";

const FORM_A = "0193b0a0-0000-7000-8000-000000000001";
const FORM_B = "0193b0a0-0000-7000-8000-000000000002";
const NOW = new Date("2026-12-14T10:07:00Z");

// As the SQL API names the columns (core rollupQuery): blobs by position.
const row = (form: string, kind: string, n: number, question = "", day = "2026-12-14") => ({
  day,
  blob1: "ws",
  blob2: form,
  blob3: kind,
  blob4: question,
  n,
});

function deps(
  pages: unknown[][],
  over: { dataset?: string; query?: Mock<RollupDeps["query"]> } = {},
) {
  const query =
    over.query ?? vi.fn<RollupDeps["query"]>(async () => ({ data: pages.shift() ?? [] }));
  const save = vi.fn<RollupDeps["save"]>(async (stats, walls) => stats.length + walls.length);
  return { dataset: over.dataset ?? "papertwig_form_events", query, save, now: () => NOW };
}

describe("rollUpFormStats", () => {
  it("reads yesterday and today and saves one entry per form and day", async () => {
    const d = deps([
      [
        row(FORM_A, "view", 3),
        row(FORM_A, "seen", 2, "q1"),
        row(FORM_A, "complete", 1),
        row(FORM_B, "view", 1, "", "2026-12-13"),
      ],
    ]);
    const result = await rollUpFormStats(d);
    expect(result).toEqual({ ok: true, rows: 4, written: 2, dropped: 0, truncated: false });
    expect(d.query).toHaveBeenCalledTimes(1);
    expect(d.query.mock.calls[0]?.[0]).toMatchObject({
      params: { since: "2026-12-13T00:00:00.000Z", until: "2026-12-14T10:07:00.000Z" },
    });
    expect(d.save).toHaveBeenCalledWith(
      [
        {
          workspaceId: "ws",
          formId: FORM_A,
          day: "2026-12-14",
          views: 3,
          starts: 0,
          completions: 1,
          questions: { q1: { seen: 2, passed: 0 } },
        },
        expect.objectContaining({ formId: FORM_B, day: "2026-12-13", views: 1 }),
      ],
      [],
    );
  });

  it("saves a wall's views apart from forms' (exit gate)", async () => {
    const wall = { ...row(FORM_B, "view", 2), blob5: "wall" };
    const d = deps([[row(FORM_A, "view", 3), wall, { ...wall, n: 1, day: "2026-12-13" }]]);
    expect(await rollUpFormStats(d)).toMatchObject({ ok: true, rows: 3, written: 3 });
    expect(d.save).toHaveBeenCalledWith(
      [expect.objectContaining({ formId: FORM_A, views: 3 })],
      [
        { workspaceId: "ws", wallId: FORM_B, day: "2026-12-14", views: 2 },
        { workspaceId: "ws", wallId: FORM_B, day: "2026-12-13", views: 1 },
      ],
    );
  });

  it("gives the same rows to save on a second run over the same data", async () => {
    const data = [row(FORM_A, "view", 3), row(FORM_A, "start", 2)];
    const first = deps([data]);
    const second = deps([data]);
    await rollUpFormStats(first);
    await rollUpFormStats(second);
    expect(second.save.mock.calls).toEqual(first.save.mock.calls);
  });

  it("reads further pages while a page is full", async () => {
    const full = Array.from({ length: ROLLUP_PAGE_ROWS }, () => row(FORM_A, "view", 1));
    const d = deps([full, [row(FORM_B, "view", 1)]]);
    const result = await rollUpFormStats(d);
    expect(d.query).toHaveBeenCalledTimes(2);
    expect(d.query.mock.calls[1]?.[0].query).toContain(`OFFSET ${ROLLUP_PAGE_ROWS}`);
    expect(result).toMatchObject({ ok: true, rows: ROLLUP_PAGE_ROWS + 1, truncated: false });
  });

  it("stops after the last page it may read and does not save the last, maybe partial, form's row", async () => {
    const pages = Array.from({ length: ROLLUP_MAX_PAGES }, (_, i) =>
      Array.from({ length: ROLLUP_PAGE_ROWS }, () =>
        row(i === ROLLUP_MAX_PAGES - 1 ? FORM_B : FORM_A, "view", 1),
      ),
    );
    const d = deps(pages);
    const result = await rollUpFormStats(d);
    expect(d.query).toHaveBeenCalledTimes(ROLLUP_MAX_PAGES);
    expect(result).toMatchObject({ ok: true, truncated: true });
    const saved = d.save.mock.calls[0]?.[0] as { formId: string }[];
    expect(saved.map((s) => s.formId)).toEqual([FORM_A]);
  });

  it("cut short on a wall's row, keeps that wall's stored row too", async () => {
    const pages = Array.from({ length: ROLLUP_MAX_PAGES }, (_, i) =>
      Array.from({ length: ROLLUP_PAGE_ROWS }, () =>
        i === ROLLUP_MAX_PAGES - 1
          ? { ...row(FORM_B, "view", 1), blob5: "wall" }
          : row(FORM_A, "view", 1),
      ),
    );
    const d = deps(pages);
    await rollUpFormStats(d);
    expect(d.save.mock.calls[0]?.[1]).toEqual([]);
    expect(d.save.mock.calls[0]?.[0]).toHaveLength(1);
  });

  it("writes nothing when a query fails, and says so", async () => {
    const failing = Object.assign(new Error("boom"), { retryable: true });
    const d = deps([], { query: vi.fn<RollupDeps["query"]>(async () => Promise.reject(failing)) });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await rollUpFormStats(d)).toEqual({ ok: false });
    expect(d.save).not.toHaveBeenCalled();
    const logged = error.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("stats.rollup");
    expect(logged).toContain('"retryable":true');
    expect(logged).toContain('"message":"boom"');
    error.mockRestore();
  });

  it("drops rows of the wrong shape and counts them", async () => {
    const d = deps([[row(FORM_A, "view", 1), row(FORM_A, "hack", 1), { nope: true }]]);
    expect(await rollUpFormStats(d)).toMatchObject({ ok: true, rows: 3, written: 1, dropped: 2 });
  });

  it("refuses a dataset name that is not a plain identifier, before any query", async () => {
    const d = deps([], { dataset: "x; drop" });
    await expect(rollUpFormStats(d)).resolves.toEqual({ ok: false });
    expect(d.query).not.toHaveBeenCalled();
  });
});

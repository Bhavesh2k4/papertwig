import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import { FormDefinition } from "./form.ts";
import { clampPage, pageProblems, pagesOf, progress } from "./form-flow.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { walk } from "./form-logic.ts";
import { REQUIRED_MESSAGE } from "./form-rules.ts";

const ids = (pages: ReturnType<typeof pagesOf>) => pages.map((p) => p.questions.map((q) => q.id));

const text = (id: string, section?: string, required = false) => ({
  id,
  label: id,
  required,
  type: "short_text" as const,
  ...(section ? { section } : {}),
});

describe("pagesOf", () => {
  it("shows the path in every layout, grouped as the layout says", () => {
    const sent = logicForm.chain((d) => fc.tuple(fc.constant(d), answersFor(d), hiddenValues));
    fc.assert(
      fc.property(sent, ([def, answers, hidden]) => {
        const route = walk(def, answers, hidden);
        const pages = pagesOf(def, route);
        expect(ids(pages).flat()).toEqual(route.path);
        if (def.layout === "single") expect(pages).toHaveLength(1);
        if (def.layout === "steps") expect(pages.every((p) => p.questions.length === 1)).toBe(true);
        if (def.layout === "sections") {
          for (const [i, page] of pages.entries()) {
            expect(page.questions.every((q) => (q.section ?? null) === page.section)).toBe(true);
            if (i > 0) expect(page.section).not.toBe(pages[i - 1]?.section);
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  const sections = FormDefinition.parse({
    layout: "sections",
    sections: [
      { id: "a", title: "A" },
      { id: "b", title: "B" },
    ],
    questions: [
      {
        ...text("a1", "a"),
        rules: [
          {
            when: {
              match: "all",
              conditions: [{ left: { answer: "a1" }, op: "equals", value: "skip" }],
            },
            jump: { question: "b1" },
          },
        ],
      },
      text("a2", "a"),
      text("b1", "b"),
      text("b2", "b"),
    ],
  });

  it("drops the rest of a section when a rule jumps out of it", () => {
    expect(ids(pagesOf(sections, walk(sections, {})))).toEqual([
      ["a1", "a2"],
      ["b1", "b2"],
    ]);
    expect(ids(pagesOf(sections, walk(sections, { a1: "skip" })))).toEqual([["a1"], ["b1", "b2"]]);
  });

  it("gives a form with no questions one empty page in single and none in steps", () => {
    const empty = { layout: "single" as const, questions: [] };
    expect(pagesOf(empty, walk(empty, {}))).toEqual([{ section: null, questions: [] }]);
    const steps = { layout: "steps" as const, questions: [], hiddenFields: [{ id: "h" }] };
    expect(pagesOf(steps, walk(steps, {}, { h: "x" }))).toEqual([]);
  });
});

describe("pageProblems", () => {
  const def = FormDefinition.parse({
    layout: "single",
    questions: [
      text("name", undefined, true),
      { id: "mail", label: "Mail", required: false, type: "email" },
    ],
  });

  it("lists required and wrong answers on the page only", () => {
    const [page] = pagesOf(def, walk(def, {}));
    expect(pageProblems(page, { mail: "nope" })).toEqual({
      name: REQUIRED_MESSAGE,
      mail: "Enter a valid email address.",
    });
    expect(pageProblems(page, { name: "Ada" })).toEqual({});
    expect(pageProblems(undefined, {})).toEqual({});
  });
});

describe("moving between pages", () => {
  it("keeps the index on a page that exists", () => {
    const pages = [{ section: null, questions: [] }];
    expect(clampPage(3, pages)).toBe(0);
    expect(clampPage(-1, pages)).toBe(0);
    expect(clampPage(0, [])).toBe(0);
  });

  it("only grows as the visitor moves forward through the same pages", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (n) => {
        const pages = Array.from({ length: n }, () => ({ section: null, questions: [] }));
        let last = -1;
        for (let i = 0; i < n; i++) {
          const p = progress(i, pages);
          expect(p).toBeGreaterThan(last);
          expect(p).toBeLessThan(1);
          last = p;
        }
      }),
    );
    expect(progress(0, [])).toBe(1);
  });
});

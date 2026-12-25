import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import { logicForm } from "./form-logic.arbitraries.ts";
import { FORM_LIMITS as L } from "./form-rules.ts";

const text = (id: string, extra: object = {}) => ({
  id,
  label: `Question ${id}`,
  required: false,
  type: "short_text",
  ...extra,
});
const choice = (id: string, extra: object = {}) =>
  text(id, {
    type: "single_choice",
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ],
    ...extra,
  });
const when = (left: object, op: string, value?: unknown) => ({
  match: "all",
  conditions: [{ left, op, ...(value === undefined ? {} : { value }) }],
});
const form = (questions: object[], extra: object = {}) => ({
  layout: "steps",
  hiddenFields: [{ id: "src" }],
  variables: [{ id: "score", initial: 0 }],
  endings: [{ id: "done", title: "Thanks" }],
  questions,
  ...extra,
});
const messages = (def: unknown) =>
  FormDefinition.safeParse(def).error?.issues.map((i) => i.message) ?? [];
const ok = (def: unknown) => FormDefinition.safeParse(def).success;

describe("logic: generated forms", () => {
  it("refuses any jump moved to the question itself or an earlier one", () => {
    const withJump = logicForm.filter((d) =>
      d.questions.some((q, i) => i > 0 && q.rules?.some((r) => r.jump && "question" in r.jump)),
    );
    fc.assert(
      fc.property(withJump, fc.nat(), (def, pick) => {
        const i = def.questions.findIndex(
          (q, k) => k > 0 && q.rules?.some((r) => r.jump && "question" in r.jump),
        );
        const back = def.questions[pick % (i + 1)]?.id ?? "";
        const questions = def.questions.map((q, k) =>
          k !== i
            ? q
            : {
                ...q,
                rules: q.rules?.map((r) =>
                  r.jump && "question" in r.jump ? { ...r, jump: { question: back } } : r,
                ),
              },
        );
        expect(messages({ ...def, questions })).toContain(
          "A rule can only go to a later question.",
        );
      }),
    );
  });

  it("refuses any show/hide condition on the question itself or a later one", () => {
    const some = logicForm.filter((d) => d.questions.length > 0);
    fc.assert(
      fc.property(some, fc.nat(), fc.nat(), (def, a, b) => {
        const i = a % def.questions.length;
        const later = def.questions[i + (b % (def.questions.length - i))]?.id ?? "";
        const questions = def.questions.map((q, k) =>
          k === i ? { ...q, showIf: when({ answer: later }, "answered") } : q,
        );
        expect(messages({ ...def, questions })).toContain("Logic can only use earlier questions.");
      }),
    );
  });
});

describe("logic: references", () => {
  it("lets rules use their own question, but conditions and recall only earlier ones", () => {
    const own = choice("a", {
      rules: [{ when: when({ answer: "a" }, "answered"), jump: { ending: "done" } }],
    });
    expect(ok(form([own]))).toBe(true);
    expect(messages(form([choice("a", { showIf: when({ answer: "a" }, "answered") })]))).toContain(
      "Logic can only use earlier questions.",
    );
    expect(
      messages(
        form([
          choice("a", {
            rules: [{ when: when({ answer: "b" }, "answered"), jump: { ending: "done" } }],
          }),
          text("b"),
        ]),
      ),
    ).toContain("Logic can only use earlier questions.");
    expect(messages(form([text("a", { label: "Hi {{q:a}}" })]))).toContain(
      "Logic can only use earlier questions.",
    );
    expect(ok(form([text("a"), text("b", { label: "Hi {{q:a}}", help: "From {{h:src}}" })]))).toBe(
      true,
    );
  });

  it("refuses unknown questions, hidden fields, variables and endings", () => {
    const rule = (r: object) => form([text("a", { rules: [r] })]);
    expect(
      messages(rule({ when: when({ answer: "zz" }, "answered"), jump: { ending: "done" } })),
    ).toContain("Pick a question this form has.");
    expect(
      messages(rule({ when: when({ hidden: "zz" }, "answered"), jump: { ending: "done" } })),
    ).toContain("Pick a hidden field this form has.");
    expect(messages(rule({ set: [{ var: "zz", op: "add", value: 1 }] }))).toContain(
      "Pick a variable this form has.",
    );
    expect(messages(rule({ set: [{ var: "score", op: "add", value: { var: "zz" } }] }))).toContain(
      "Pick a variable this form has.",
    );
    expect(messages(rule({ jump: { ending: "zz" } }))).toContain("Pick an ending this form has.");
    expect(messages(rule({ jump: { question: "zz" } }))).toContain(
      "Pick a question this form has.",
    );
    expect(messages(form([text("a", { label: "{{h:zz}}" })]))).toContain(
      "Pick a hidden field this form has.",
    );
  });

  it("shows variables only on endings, and never recalls files, signatures or matrices", () => {
    expect(messages(form([text("a", { label: "Score {{v:score}}" })]))).toContain(
      "Variables can only be shown on endings.",
    );
    expect(
      ok(form([text("a")], { endings: [{ id: "done", title: "Score {{v:score}} {{q:a}}" }] })),
    ).toBe(true);
    const sig = text("s", { type: "signature" });
    expect(messages(form([sig, text("b", { label: "{{q:s}}" })]))).toContain(
      "This answer cannot be shown in text.",
    );
  });

  it("refuses a rule with neither a calculation nor a jump", () => {
    expect(ok(form([text("a", { rules: [{ when: when({ answer: "a" }, "answered") }] })]))).toBe(
      false,
    );
    expect(ok(form([text("a", { rules: [{ set: [] }] })]))).toBe(false);
  });

  it("refuses an id shared by a question, a hidden field or a variable", () => {
    expect(messages(form([text("src")]))).toContain("Ids must be unique.");
    expect(messages(form([text("score")]))).toContain("Ids must be unique.");
    expect(
      messages(
        form([text("a")], {
          endings: [
            { id: "x", title: "A" },
            { id: "x", title: "B" },
          ],
        }),
      ),
    ).toContain("Ids must be unique.");
  });
});

describe("logic: operators and values", () => {
  const cond = (q: object, op: string, value?: unknown) =>
    messages(
      form([q, text("next", { showIf: when({ answer: (q as { id: string }).id }, op, value) })]),
    );

  it("refuses an operator that does not fit the answer", () => {
    const fit = "This check does not fit this answer.";
    expect(cond(text("a"), "gt", 3)).toContain(fit);
    expect(cond(choice("a"), "contains", "y")).toContain(fit);
    expect(cond(choice("a"), "all_of", ["yes"])).toContain(fit);
    expect(cond(text("a", { type: "signature" }), "equals", "x")).toContain(fit);
    expect(messages(form([text("a", { showIf: when({ var: "score" }, "answered") })]))).toContain(
      fit,
    );
  });

  it("refuses a value of the wrong shape", () => {
    expect(cond(text("a"), "equals", 3)).toContain("Enter some text.");
    expect(cond(text("a", { type: "nps" }), "gte", "9")).toContain("Enter a number.");
    expect(cond(text("a", { type: "date" }), "lt", "2026-02-30")).toContain("Pick a real date.");
    expect(cond(choice("a"), "any_of", ["maybe"])).toContain("Pick options this question has.");
    expect(cond(choice("a"), "any_of", ["yes", "yes"])).toContain("Pick each option once.");
    expect(cond(choice("a"), "answered", ["yes"])).toContain("This check takes no value.");
    expect(cond(choice("a"), "any_of", [])).not.toEqual([]);
  });

  it("refuses text answers in calculations", () => {
    const def = form([
      text("a", { rules: [{ set: [{ var: "score", op: "add", value: { answer: "a" } }] }] }),
    ]);
    expect(messages(def)).toContain("Only number answers can be used in sums.");
  });

  it("caps expressions by depth and by size", () => {
    const deep = (n: number) => {
      let e: unknown = 1;
      for (let k = 1; k < n; k++) e = { op: "round", args: [e] };
      return e;
    };
    const calc = (value: unknown) =>
      form([text("a", { rules: [{ set: [{ var: "score", op: "set", value }] }] })]);
    expect(ok(calc(deep(L.expressionDepth)))).toBe(true);
    expect(ok(calc(deep(L.expressionDepth + 1)))).toBe(false);
    expect(ok(calc(deep(10_000)))).toBe(false);
    // A full tree 6 levels deep has 63 nodes: shallow enough, too many nodes.
    const wide = (n: number): unknown =>
      n <= 1 ? 1 : { op: "add", args: [wide(n - 1), wide(n - 1)] };
    expect(messages(calc(wide(6)))).toContain("This calculation is too long.");
    expect(ok(calc(wide(5)))).toBe(true);
    expect(ok(calc(Number.POSITIVE_INFINITY))).toBe(false);
    expect(ok(calc({ op: "power", args: [2, 3] }))).toBe(false);
  });

  it("caps rules, conditions, variables, endings, hidden fields and sections", () => {
    const many = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
    const r = { jump: { ending: "done" } };
    expect(ok(form([text("a", { rules: many(L.rulesPerQuestion, () => r) })]))).toBe(true);
    expect(ok(form([text("a", { rules: many(L.rulesPerQuestion + 1, () => r) })]))).toBe(false);
    const cs = (n: number) => ({
      match: "any",
      conditions: many(n, () => ({ left: { hidden: "src" }, op: "answered" })),
    });
    expect(ok(form([text("a", { showIf: cs(L.conditionsPerGroup) })]))).toBe(true);
    expect(ok(form([text("a", { showIf: cs(L.conditionsPerGroup + 1) })]))).toBe(false);
    expect(
      ok(form([], { variables: many(L.variables + 1, (i) => ({ id: `v${i}`, initial: 0 })) })),
    ).toBe(false);
    expect(
      ok(form([], { endings: many(L.endings + 1, (i) => ({ id: `e${i}`, title: "E" })) })),
    ).toBe(false);
    expect(ok(form([], { hiddenFields: many(L.hiddenFields + 1, (i) => ({ id: `h${i}` })) }))).toBe(
      false,
    );
    expect(
      ok(
        form([], {
          layout: "sections",
          sections: many(L.sections + 1, (i) => ({ id: `s${i}`, title: "S" })),
        }),
      ),
    ).toBe(false);
  });
});

describe("logic: sections layout", () => {
  const sections = [
    { id: "one", title: "One" },
    { id: "two", title: "Two" },
  ];
  const sec = (questions: object[]) => form(questions, { layout: "sections", sections });

  it("accepts questions grouped in section order, with jumps to a section's start", () => {
    expect(
      ok(
        sec([
          text("a", { section: "one", rules: [{ jump: { question: "c" } }] }),
          text("b", { section: "one" }),
          text("c", { section: "two" }),
        ]),
      ),
    ).toBe(true);
  });

  it("refuses a jump into the middle of a section", () => {
    expect(
      messages(
        sec([
          text("a", { section: "one", rules: [{ jump: { question: "c" } }] }),
          text("b", { section: "two" }),
          text("c", { section: "two" }),
        ]),
      ),
    ).toContain("With Pages, a rule can only go to the first question of a page.");
  });

  it("refuses a question outside a section, or a section split or out of order", () => {
    expect(messages(sec([text("a")]))).toContain("Put this question on a page.");
    expect(messages(sec([text("a", { section: "nope" })]))).toContain(
      "Put this question on a page.",
    );
    const split = sec([
      text("a", { section: "one" }),
      text("b", { section: "two" }),
      text("c", { section: "one" }),
    ]);
    expect(messages(split)).toContain("Keep each page's questions together.");
    expect(messages(sec([text("a", { section: "two" }), text("b", { section: "one" })]))).toContain(
      "Keep each page's questions together.",
    );
  });

  it("refuses sections in the other layouts", () => {
    const msg = "Pages are only used in the Pages layout.";
    expect(messages(form([], { sections }))).toContain(msg);
    expect(messages(form([text("a", { section: "one" })]))).toContain(msg);
  });
});

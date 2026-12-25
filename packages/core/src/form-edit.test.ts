import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FormDefinition, FormDraft, formProblems, pictureMissing } from "./form.ts";
import {
  addEnding,
  addHiddenField,
  addQuestion,
  addSection,
  addVariable,
  BUILDER_TYPES,
  blankQuestion,
  changeType,
  deleteItem,
  deleteQuestion,
  deleteSection,
  duplicateEnding,
  duplicateQuestion,
  emptyForm,
  moveEnding,
  moveQuestion,
  renameItem,
  replaceQuestion,
  setLayout,
  setSettings,
  usesOf,
} from "./form-edit.ts";
import { logicForm } from "./form-logic.arbitraries.ts";
import { CreateFormInput, formSlug, freeSlug, SaveDraftInput } from "./form-meta.ts";
import { Question } from "./form-questions.ts";
import { FORM_LIMITS, LAYOUTS } from "./form-rules.ts";

const valid = (def: unknown) => FormDefinition.safeParse(def).success;
const messages = (def: FormDefinition) => formProblems(def).map((p) => p.message);
const GONE = "Pick a question this form has.";
const GONE_VAR = "Pick a variable this form has.";
const GONE_HIDDEN = "Pick a hidden field this form has.";

// "Do you have a company?" then "Company name", shown only if the first is yes.
function companyForm(): FormDefinition {
  return FormDefinition.parse({
    layout: "steps",
    questions: [
      {
        id: "has",
        type: "single_choice",
        label: "Do you have a company?",
        required: true,
        options: [
          { id: "yes", label: "Yes" },
          { id: "no", label: "No" },
        ],
        rules: [
          {
            when: {
              match: "all",
              conditions: [{ left: { answer: "has" }, op: "any_of", value: ["no"] }],
            },
            jump: { question: "email" },
          },
        ],
      },
      {
        id: "name",
        type: "short_text",
        label: "Company name",
        required: false,
        showIf: {
          match: "all",
          conditions: [{ left: { answer: "has" }, op: "any_of", value: ["yes"] }],
        },
      },
      { id: "email", type: "email", label: "Email for {{q:name}}", required: true },
    ],
  });
}

describe("blank questions", () => {
  it.each(BUILDER_TYPES)("a new %s question passes its schema in every layout", (type) => {
    expect(Question.safeParse(blankQuestion(type, "q1")).success).toBe(true);
    for (const layout of LAYOUTS) {
      const def = addQuestion(setLayout(emptyForm(), layout), type).def;
      // A new picture question waits for its pictures; nothing else is wrong with it.
      const expected =
        type === "picture_choice"
          ? [0, 1].map((j) => ({
              path: ["questions", 0, "options", j, "imageId"],
              message: pictureMissing(j + 1),
            }))
          : [];
      expect(formProblems(def)).toEqual(expected);
    }
  });
});

describe("add, duplicate and move", () => {
  it("adds after a question with an id no one uses", () => {
    let def = addQuestion(emptyForm(), "short_text").def;
    def = addVariable(def); // score1
    def = { ...def, hiddenFields: [{ id: "q2" }] };
    const { def: next, id } = addQuestion(def, "email", -1);
    expect(id).toBe("q3");
    expect(next.questions.map((q) => q.id)).toEqual(["q3", "q1"]);
  });

  it("in sections, a new question joins the section of the one before it", () => {
    let def = setLayout(emptyForm(), "sections");
    def = addQuestion(def, "short_text").def;
    def = addSection(def);
    def = addQuestion(def, "email").def;
    expect(def.questions.map((q) => q.section)).toEqual(["s1", "s1"]);
    expect(formProblems(def)).toEqual([]);
  });

  it("duplicates without logic and with a new id", () => {
    const { def, id } = duplicateQuestion(companyForm(), "name");
    expect(id).toBe("q1");
    const copy = def.questions[2];
    expect(copy).toMatchObject({ id: "q1", label: "Company name" });
    expect(copy?.showIf).toBeUndefined();
    expect(formProblems(def)).toEqual([]);
  });

  it("changing a type keeps the title, required flag and logic, and starts its settings blank", () => {
    const def = changeType(companyForm(), "name", "single_choice");
    expect(def.questions[1]).toMatchObject({
      id: "name",
      type: "single_choice",
      label: "Company name",
      required: false,
      options: [{ label: "Option 1" }, { label: "Option 2" }],
    });
    expect(def.questions[1]?.showIf).toEqual(companyForm().questions[1]?.showIf);
    expect(formProblems(def)).toEqual([]);
    expect(changeType(def, "name", "single_choice")).toBe(def);
  });

  describe("changing between types with options", () => {
    const cities = (type: "single_choice" | "dropdown", n: number): FormDefinition => {
      const options = Array.from({ length: n }, (_, k) => ({
        id: `o${k + 1}`,
        label: `City ${k}`,
      }));
      const last = { left: { answer: "a" }, op: "any_of" as const, value: [`o${n}`] };
      const rules = [
        { when: { match: "all" as const, conditions: [last] }, jump: { question: "z" } },
      ];
      return {
        layout: "steps",
        questions: [
          { ...blankQuestion(type, "a"), options, rules } as Question,
          blankQuestion("email", "b"),
          blankQuestion("email", "z"),
        ],
      };
    };
    const labels = (def: FormDefinition) => {
      const q = def.questions[0];
      return q && "options" in q ? q.options.map((o) => o.label) : null;
    };

    it("keeps the options, so rules still mean the same answers", () => {
      const def = cities("single_choice", 3);
      for (const type of ["multiple_choice", "dropdown"] as const) {
        const next = changeType(def, "a", type);
        expect(labels(next)).toEqual(["City 0", "City 1", "City 2"]);
        expect(next.questions[0]?.rules).toEqual(def.questions[0]?.rules);
        expect(formProblems(next)).toEqual([]);
      }
      // Pictures are still to be added; how many may be picked stays.
      const one = changeType(def, "a", "picture_choice");
      expect(one.questions[0]).toMatchObject({ multiple: false });
      expect(messages(one)).toEqual([1, 2, 3].map(pictureMissing));
      const many = changeType(changeType(def, "a", "multiple_choice"), "a", "picture_choice");
      expect(many.questions[0]).toMatchObject({ multiple: true });
      // Ranking has no such rules: flagged there, and right again after changing back.
      const ranked = changeType(def, "a", "ranking");
      expect(messages(ranked)).toEqual(["This check does not fit this answer."]);
      expect(changeType(ranked, "a", "single_choice")).toEqual(def);
    });

    it("leaves pictures behind", () => {
      const imageId = "0193f1e2-0000-4000-8000-000000000000";
      const options = [{ id: "o1", label: "Calm", imageId }];
      const q = { ...blankQuestion("picture_choice", "a"), options } as Question;
      const next = changeType({ layout: "steps", questions: [q] }, "a", "single_choice");
      expect(next.questions[0]).toMatchObject({ options: [{ id: "o1", label: "Calm" }] });
      expect(formProblems(next)).toEqual([]);
    });

    it("keeps as many as the type takes; a rule for one that went is to be finished", () => {
      const next = changeType(cities("dropdown", 60), "a", "single_choice");
      expect(labels(next)).toHaveLength(FORM_LIMITS.options);
      expect(messages(next)).toEqual(["Pick at least one option."]);
      expect(labels(changeType(cities("single_choice", 1), "a", "ranking"))).toEqual([
        "City 0",
        "Option 2",
      ]);
    });

    it("by way of a type without options, rules never take up the new options", () => {
      const text = changeType(cities("single_choice", 2), "a", "short_text");
      expect(messages(text)).toEqual(["This check does not fit this answer."]);
      const back = changeType(text, "a", "single_choice");
      expect(labels(back)).toEqual(["Option 1", "Option 2"]);
      expect(messages(back)).toEqual(["Pick at least one option."]);
    });

    it("any change of type keeps the draft savable", () => {
      fc.assert(
        fc.property(logicForm, fc.nat(), fc.constantFrom(...BUILDER_TYPES), (def, k, type) => {
          const q = def.questions[k % (def.questions.length || 1)];
          if (!q) return;
          const next = changeType(def, q.id, type);
          expect(FormDraft.safeParse(next).error).toBeUndefined();
        }),
        { numRuns: 500 },
      );
    });
  });

  it("a type change that breaks logic reading the answer is flagged", () => {
    const def = changeType(companyForm(), "has", "short_text");
    expect(def.questions[0]?.type).toBe("short_text");
    expect(formProblems(def).length).toBeGreaterThan(0);
  });

  it("moving a question above one it depends on is allowed and flagged", () => {
    const moved = moveQuestion(companyForm(), 1, 0);
    expect(moved.questions.map((q) => q.id)).toEqual(["name", "has", "email"]);
    expect(FormDraft.safeParse(moved).success).toBe(true);
    expect(messages(moved)).toContain("Logic can only use earlier questions.");
  });

  it("moving a jump's target above it is flagged", () => {
    const moved = moveQuestion(companyForm(), 2, 0);
    expect(messages(moved)).toContain("A rule can only go to a later question.");
  });

  it("ignores moves out of range", () => {
    const def = companyForm();
    expect(moveQuestion(def, 0, 3)).toBe(def);
    expect(moveQuestion(def, -1, 0)).toBe(def);
  });

  it("any move keeps the draft savable, and moving back restores it", () => {
    fc.assert(
      fc.property(
        logicForm.filter((d) => d.questions.length > 1),
        fc.nat(),
        fc.nat(),
        (def, a, b) => {
          const from = a % def.questions.length;
          const to = b % def.questions.length;
          const moved = moveQuestion(def, from, to);
          expect(FormDraft.safeParse(moved).success).toBe(true);
          expect(Array.isArray(formProblems(moved))).toBe(true);
          expect(moveQuestion(moved, to, from)).toEqual(def);
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe("delete", () => {
  it("keeps what used a deleted question's answer, to be fixed before publishing", () => {
    const form = companyForm();
    const def = deleteQuestion(form, "has");
    // Not dropped: "Company name" would then be asked of everyone.
    expect(def.questions[0]?.showIf).toEqual(form.questions[1]?.showIf);
    expect(messages(def)).toEqual([GONE]);
    expect(FormDraft.safeParse(def).success).toBe(true);
    // Nothing comes after the email question: the rule stays, for the owner to finish.
    const noEmail = deleteQuestion(companyForm(), "email");
    expect(noEmail.questions[0]?.rules?.[0]).toMatchObject({ when: { match: "all" } });
    expect(noEmail.questions[0]?.rules?.[0]?.jump).toBeUndefined();
    expect(messages(noEmail)).toEqual(["Choose where this rule goes."]);
    const noName = deleteQuestion(companyForm(), "name");
    expect(noName.questions[1]?.label).toBe("Email for");
  });

  it("keeps a sum with a deleted question's answer, to be fixed", () => {
    const set = [{ var: "score1", op: "add" as const, value: { answer: "stars" } }];
    const def = addVariable({
      layout: "steps",
      questions: [
        blankQuestion("rating", "stars"),
        { ...blankQuestion("short_text", "why"), rules: [{ set }] },
      ],
    });
    expect(formProblems(def)).toEqual([]);
    const next = deleteQuestion(def, "stars");
    expect(next.questions[0]?.rules).toEqual([{ set }]);
    expect(messages(next)).toEqual([GONE]);
  });

  it("a new question never takes over a deleted one's rules", () => {
    let def = addQuestion(emptyForm(), "single_choice").def;
    def = addQuestion(def, "short_text").def;
    const uses = { left: { answer: "q1" }, op: "any_of" as const, value: ["o1"] };
    def = {
      ...def,
      questions: def.questions.map((q) =>
        q.id === "q2" ? { ...q, showIf: { match: "all", conditions: [uses] } } : q,
      ),
    };
    expect(formProblems(def)).toEqual([]);
    const gone = deleteQuestion(def, "q1");
    // Same type, same options: with the old id the rule would quietly work again.
    const added = addQuestion(gone, "single_choice", -1);
    expect(added.id).toBe("q3");
    expect(messages(added.def)).toEqual([GONE]);
    expect(duplicateQuestion(gone, "q2").id).toBe("q3");
  });

  it("sends rules that went to a deleted question or ending on to the next one", () => {
    const form = companyForm();
    const next = deleteQuestion(
      { ...form, questions: [...form.questions, { ...blankQuestion("rating", "last") }] },
      "email",
    );
    expect(next.questions[0]?.rules?.[0]?.jump).toEqual({ question: "last" });
    const endings = [
      { id: "usual", title: "Thanks" },
      { id: "other", title: "Not for you" },
    ];
    const first = { ...blankQuestion("rating", "r"), rules: [{ jump: { ending: "other" } }] };
    const gone = deleteItem(
      { layout: "steps", questions: [first], endings },
      { kind: "ending", id: "other" },
    );
    expect(gone.questions[0]?.rules).toEqual([{ jump: { ending: "usual" } }]);
  });

  it("rules forget a deleted option; one left with none stays to be finished", () => {
    const form = companyForm();
    const q = form.questions[0];
    if (q?.type !== "single_choice") throw new Error("a choice question");
    const points = {
      when: { match: "all" as const, conditions: q.rules?.[0]?.when?.conditions ?? [] },
      set: [{ var: "score", op: "add" as const, value: 5 }],
    };
    const def = {
      ...form,
      variables: [{ id: "score", initial: 0 }],
      questions: [{ ...q, rules: [points, ...(q.rules ?? [])] }, ...form.questions.slice(1)],
    };
    const [yes] = q.options;
    if (!yes) throw new Error("an option");
    const next = replaceQuestion(def, { ...q, rules: def.questions[0]?.rules, options: [yes] });
    // Its points go with it; its rule is left without an answer.
    expect(next.questions[0]?.rules).toEqual([
      {
        when: { match: "all", conditions: [{ left: { answer: "has" }, op: "any_of" }] },
        jump: { question: "email" },
      },
    ]);
    expect(messages(next)).toEqual(["Pick at least one option."]);
  });

  it("deleting any question leaves every other question's checks and sums as they were", () => {
    fc.assert(
      fc.property(
        logicForm.filter((d) => d.questions.length > 0),
        fc.nat(),
        (def, k) => {
          const q = def.questions[k % def.questions.length];
          if (!q) return;
          const next = deleteQuestion(def, q.id);
          const rest = def.questions.filter((x) => x.id !== q.id);
          const logicOf = (x: Question) => ({
            id: x.id,
            showIf: x.showIf,
            rules: x.rules?.map(({ when, set }) => ({ when, set })),
          });
          // The same checks: no rule fits more people than before.
          expect(next.questions.map(logicOf)).toEqual(rest.map(logicOf));
          // What used the answer is flagged, which stops a publish; nothing else is.
          const uses = JSON.stringify(rest.map(logicOf)).includes(`{"answer":"${q.id}"}`);
          expect([...new Set(messages(next))]).toEqual(uses ? [GONE] : []);
          expect(JSON.stringify(next)).not.toContain(`{{q:${q.id}}}`);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("keeps a rule that checks a deleted variable or hidden field, to be fixed", () => {
    const yes = { left: { answer: "has" }, op: "any_of" as const, value: ["yes"] };
    const checks = {
      var: { left: { var: "score" }, op: "gte" as const, value: 10 },
      hidden: { left: { hidden: "src" }, op: "equals" as const, value: "ads" },
    };
    for (const kind of ["var", "hidden"] as const) {
      const both = { match: "all" as const, conditions: [yes, checks[kind]] };
      const only = { match: "all" as const, conditions: [checks[kind]] };
      const form = companyForm();
      const def: FormDefinition = {
        ...form,
        variables: [{ id: "score", initial: 0 }],
        hiddenFields: [{ id: "src" }],
        questions: form.questions.map((q) =>
          q.id === "has"
            ? { ...q, rules: [{ when: both, jump: { question: "email" } }] }
            : q.id === "name"
              ? { ...q, showIf: only }
              : q,
        ),
      };
      expect(formProblems(def)).toEqual([]);
      const next = deleteItem(def, { kind, id: kind === "var" ? "score" : "src" });
      // "Yes and score at least 10" does not become "Yes", nor "only asked if" "everyone".
      expect(next.questions).toEqual(def.questions);
      const gone = kind === "var" ? GONE_VAR : GONE_HIDDEN;
      expect(messages(next)).toEqual([gone, gone]);
    }
  });

  it("drops what only changes a deleted variable, and keeps sums that read it", () => {
    const set = (to: string, value: number | { var: string }) => [
      { var: to, op: "add" as const, value },
    ];
    const def: FormDefinition = {
      layout: "steps",
      variables: [
        { id: "score", initial: 0 },
        { id: "total", initial: 0 },
      ],
      questions: [
        {
          ...blankQuestion("rating", "a"),
          rules: [{ set: set("score", 5) }, { set: set("total", { var: "score" }) }],
        },
      ],
    };
    const next = deleteItem(def, { kind: "var", id: "score" });
    expect(next.questions[0]?.rules).toEqual([{ set: set("total", { var: "score" }) }]);
    expect(messages(next)).toEqual([GONE_VAR]);
  });

  it("a new variable or hidden field takes over a deleted one's rules only by its name", () => {
    const check = (left: { var: string } | { hidden: string }) => ({
      match: "all" as const,
      conditions: [{ left, op: "equals" as const, value: "var" in left ? 1 : "ads" }],
    });
    const showIf = (
      left: { var: string } | { hidden: string },
      def: FormDefinition,
    ): FormDefinition => ({
      ...def,
      questions: [{ ...blankQuestion("email", "a"), showIf: check(left) }],
    });
    let vars = showIf({ var: "score1" }, addVariable(emptyForm()));
    vars = addVariable(deleteItem(vars, { kind: "var", id: "score1" }));
    expect(vars.variables).toEqual([{ id: "score2", initial: 0 }]);
    expect(messages(vars)).toEqual([GONE_VAR]);
    expect(formProblems(renameItem(vars, { kind: "var", id: "score2" }, "score1"))).toEqual([]);

    let hidden = showIf({ hidden: "h1" }, addHiddenField(emptyForm()));
    hidden = addHiddenField(deleteItem(hidden, { kind: "hidden", id: "h1" }));
    expect(hidden.hiddenFields).toEqual([{ id: "h2" }]);
    expect(messages(hidden)).toEqual([GONE_HIDDEN]);
    expect(formProblems(renameItem(hidden, { kind: "hidden", id: "h2" }, "h1"))).toEqual([]);
  });

  it("deleting any hidden field or variable leaves every check as it was", () => {
    fc.assert(
      fc.property(logicForm, fc.nat(), fc.constantFrom("hidden", "var"), (def, k, kind) => {
        const list = kind === "hidden" ? def.hiddenFields : def.variables;
        const item = list?.[k % (list?.length || 1)];
        if (!item) return;
        const next = deleteItem(def, { kind, id: item.id });
        const logicOf = (d: FormDefinition) =>
          d.questions.map(({ showIf, rules }) => ({ showIf, rules: rules ?? [] }));
        // Only calculations that change it go, with a rule that did nothing else.
        const kept = logicOf(def).map(({ showIf, rules }) => ({
          showIf,
          rules: rules.flatMap(({ set, ...rule }) => {
            const left = set?.filter((c) => kind === "hidden" || c.var !== item.id);
            if (set && !left?.length && !rule.jump) return [];
            return [{ ...rule, ...(left?.length ? { set: left } : {}) }];
          }),
        }));
        expect(logicOf(next)).toEqual(kept);
        // What still uses it is flagged, which stops a publish; nothing else is.
        const uses = JSON.stringify(kept).includes(`{"${kind}":"${item.id}"}`);
        const gone = kind === "var" ? GONE_VAR : GONE_HIDDEN;
        expect([...new Set(messages(next))]).toEqual(uses ? [gone] : []);
        expect(JSON.stringify(next)).not.toContain(`{{${kind[0]}:${item.id}}}`);
      }),
      { numRuns: 300 },
    );
  });

  it("deleting any ending of a valid form leaves a valid form", () => {
    fc.assert(
      fc.property(logicForm, fc.nat(), (def, k) => {
        const item = def.endings?.[k % (def.endings.length || 1)];
        if (!item) return;
        const next = deleteItem(def, { kind: "ending", id: item.id });
        expect(formProblems(next)).toEqual([]);
        expect(JSON.stringify(next)).not.toContain(`"ending":"${item.id}"`);
      }),
      { numRuns: 300 },
    );
  });

  it("deleting a section moves its questions to the one before", () => {
    let def = setLayout(addQuestion(emptyForm(), "email").def, "sections");
    def = addSection(def);
    def = { ...def, questions: def.questions.map((q) => ({ ...q, section: "s2" })) };
    def = deleteSection(def, "s2");
    expect(def.sections?.map((s) => s.id)).toEqual(["s1"]);
    expect(def.sections?.map((s) => s.title)).toEqual(["Page 1"]);
    expect(def.questions[0]?.section).toBe("s1");
    expect(deleteSection(def, "s1")).toBe(def); // the last section stays
  });
});

describe("layout, names and endings", () => {
  it("switching to sections flags a jump into a section's middle; switching back clears it", () => {
    const sections = setLayout(companyForm(), "sections");
    expect(sections.questions.every((q) => q.section === "s1")).toBe(true);
    expect(messages(sections)).toEqual([
      "With Pages, a rule can only go to the first question of a page.",
    ]);
    const back = setLayout(sections, "single");
    expect(back.sections).toBeUndefined();
    expect(back.questions.every((q) => q.section === undefined)).toBe(true);
    expect(formProblems(back)).toEqual([]);
  });

  it("lists where a hidden field or variable is used", () => {
    const def: FormDefinition = {
      ...companyForm(),
      hiddenFields: [{ id: "src" }, { id: "spare" }],
      endings: [{ id: "end1", title: "From {{h:src}}" }],
    };
    def.questions[1] = { ...def.questions[1], label: "Name ({{h:src}})" } as Question;
    expect(usesOf(def, { kind: "hidden", id: "src" })).toEqual(["name", "ending 1"]);
    expect(usesOf(def, { kind: "hidden", id: "spare" })).toEqual([]);
  });

  it("renames a hidden field and every use of it", () => {
    let def = addHiddenField(companyForm());
    def = {
      ...def,
      questions: def.questions.map((q) =>
        q.id === "email" ? { ...q, label: "Email {{h:h1}}" } : q,
      ),
    };
    const renamed = renameItem(def, { kind: "hidden", id: "h1" }, "utm_source");
    expect(renamed.hiddenFields).toEqual([{ id: "utm_source" }]);
    expect(renamed.questions[2]?.label).toBe("Email {{h:utm_source}}");
    expect(formProblems(renamed)).toEqual([]);
    // Taken or unsafe names change nothing.
    expect(renameItem(def, { kind: "hidden", id: "h1" }, "email")).toBe(def);
    expect(renameItem(def, { kind: "hidden", id: "h1" }, "constructor")).toBe(def);
    expect(renameItem(def, { kind: "hidden", id: "h1" }, "Bad Name")).toBe(def);
  });

  it("renames a variable inside calculations and endings", () => {
    let def = addEnding(addVariable(companyForm()));
    def = {
      ...def,
      endings: [{ id: "end1", title: "Score {{v:score1}}" }],
      questions: def.questions.map((q) =>
        q.id === "has"
          ? {
              ...q,
              rules: [
                {
                  set: [
                    {
                      var: "score1",
                      op: "add",
                      value: { op: "add", args: [{ var: "score1" }, 1] },
                    },
                  ],
                },
              ],
            }
          : q,
      ),
    };
    const renamed = renameItem(def, { kind: "var", id: "score1" }, "points");
    expect(JSON.stringify(renamed)).not.toContain("score1");
    expect(renamed.endings?.[0]?.title).toBe("Score {{v:points}}");
    expect(formProblems(renamed)).toEqual([]);
  });
});

describe("draft and full schemas", () => {
  it("a draft may have broken logic; a definition may not", () => {
    const broken = moveQuestion(companyForm(), 1, 0);
    expect(FormDraft.safeParse(broken).success).toBe(true);
    expect(valid(broken)).toBe(false);
  });

  it("a draft still needs the right shape and size", () => {
    expect(FormDraft.safeParse({ layout: "steps", questions: [{ id: "x" }] }).success).toBe(false);
    const dup = {
      layout: "steps",
      questions: [blankQuestion("email", "a"), blankQuestion("email", "a")],
    };
    expect(FormDraft.safeParse(dup).success).toBe(false);
    // 100 questions of 50 long options is about 1 MB, over the 256 KB cap.
    const options = Array.from({ length: FORM_LIMITS.options }, (_, k) => ({
      id: `o${k}`,
      label: "x".repeat(FORM_LIMITS.optionChars),
    }));
    const big = {
      layout: "steps",
      questions: Array.from({ length: FORM_LIMITS.questions }, (_, i) => ({
        ...blankQuestion("single_choice", `q${i}`),
        options,
      })),
    };
    const r = FormDraft.safeParse(big);
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("This form is too large to save.");
  });

  it("save input takes a draft; create input refuses a bad project id", () => {
    const draft = moveQuestion(companyForm(), 1, 0);
    const id = "0193f1e2-0000-7000-8000-000000000000";
    expect(SaveDraftInput.safeParse({ id, revision: 0, name: "A", draft }).success).toBe(true);
    expect(SaveDraftInput.safeParse({ id, revision: -1, name: "A", draft }).success).toBe(false);
    expect(SaveDraftInput.safeParse({ id, revision: 0, name: " ", draft }).success).toBe(false);
    expect(CreateFormInput.safeParse({ projectId: "nope", name: "A" }).success).toBe(false);
  });
});

describe("formSlug", () => {
  it.each([
    ["Contact us", "contact-us"],
    ["  Café -- Menü!  ", "cafe-menu"],
    ["日本語", "form"],
    ["---", "form"],
    ["A".repeat(100), "a".repeat(56)],
  ])("%s → %s", (name, slug) => {
    expect(formSlug(name)).toBe(slug);
  });
});

describe("freeSlug", () => {
  it("keeps a free slug and numbers a taken one from 2", () => {
    expect(freeSlug("contact", new Set())).toBe("contact");
    expect(freeSlug("contact", new Set(["contact"]))).toBe("contact-2");
    expect(freeSlug("contact", new Set(["contact", "contact-2", "contact-4"]))).toBe("contact-3");
  });
});

describe("endings order and settings (builder refresh)", () => {
  const base = FormDefinition.parse({
    layout: "single",
    questions: [{ id: "q1", type: "short_text", label: "Name", required: false }],
    endings: [
      { id: "end1", title: "One" },
      { id: "end2", title: "Two" },
    ],
  });

  it("makes an ending the default by moving it to the top", () => {
    const moved = moveEnding(base, 1, 0);
    expect(moved.endings?.map((e) => e.id)).toEqual(["end2", "end1"]);
    expect(base.endings?.map((e) => e.id)).toEqual(["end1", "end2"]);
    expect(moveEnding(base, 0, 5)).toBe(base);
  });

  it("duplicates an ending right after it with a new id", () => {
    const { def, id } = duplicateEnding(base, "end1");
    expect(id).toBe("end3");
    expect(def.endings?.map((e) => [e.id, e.title])).toEqual([
      ["end1", "One"],
      ["end3", "One"],
      ["end2", "Two"],
    ]);
    expect(duplicateEnding(base, "nope").def).toBe(base);
  });

  it("merges settings, removes cleared keys and drops empty settings", () => {
    const on = setSettings(base, { closed: true, preview: { title: "Hi" } });
    expect(on.settings).toEqual({ closed: true, preview: { title: "Hi" } });
    const off = setSettings(on, { closed: undefined, preview: { title: undefined } });
    expect(off.settings).toBeUndefined();
    expect("settings" in off).toBe(false);
    expect(FormDefinition.safeParse(on).success).toBe(true);
  });
});

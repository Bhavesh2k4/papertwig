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

  it("changing a type keeps the title, required flag and logic, and starts settings blank", () => {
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
    expect(messages(moved)).toContain("Jumps can only go to a later question.");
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
  it("removes what pointed at a deleted question", () => {
    const def = deleteQuestion(companyForm(), "has");
    expect(def.questions[0]?.showIf).toBeUndefined();
    expect(formProblems(def)).toEqual([]);
    const noEmail = deleteQuestion(companyForm(), "email");
    expect(noEmail.questions[0]?.rules).toBeUndefined();
    const noName = deleteQuestion(companyForm(), "name");
    expect(noName.questions[1]?.label).toBe("Email for");
  });

  it("deleting any question of a valid form leaves a valid form", () => {
    fc.assert(
      fc.property(
        logicForm.filter((d) => d.questions.length > 0),
        fc.nat(),
        (def, k) => {
          const q = def.questions[k % def.questions.length];
          if (!q) return;
          const next = deleteQuestion(def, q.id);
          expect(next.questions).toHaveLength(def.questions.length - 1);
          expect(formProblems(next)).toEqual([]);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("deleting any hidden field, variable or ending of a valid form leaves a valid form", () => {
    fc.assert(
      fc.property(
        logicForm,
        fc.nat(),
        fc.constantFrom("hidden", "var", "ending"),
        (def, k, kind) => {
          const list =
            kind === "hidden" ? def.hiddenFields : kind === "var" ? def.variables : def.endings;
          const item = list?.[k % (list?.length || 1)];
          if (!item) return;
          const next = deleteItem(def, { kind, id: item.id });
          expect(formProblems(next)).toEqual([]);
          // No condition, calculation, jump or recall still names it.
          const json = JSON.stringify(next);
          const key = kind === "var" ? "var" : kind;
          expect(json).not.toContain(`"${key}":"${item.id}"`);
          expect(json).not.toContain(`{{${kind[0]}:${item.id}}}`);
        },
      ),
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
    expect(messages(sections)).toEqual(["With Pages, jump to the first question of a page."]);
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

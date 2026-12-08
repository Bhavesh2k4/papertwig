import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import { FormDefinition } from "./form.ts";
import { REQUIRED_MESSAGE } from "./form-answers.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { walk } from "./form-logic.ts";
import { FORM_LIMITS as L } from "./form-rules.ts";
import { checkSubmission } from "./form-submission.ts";

const def = FormDefinition.parse({
  layout: "steps",
  hiddenFields: [{ id: "src" }],
  questions: [
    {
      id: "pet",
      label: "Pet?",
      required: true,
      type: "single_choice",
      options: [
        { id: "yes", label: "Yes" },
        { id: "no", label: "No" },
      ],
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "pet" }, op: "any_of", value: ["no"] }],
          },
          jump: { question: "email" },
        },
      ],
    },
    { id: "name", label: "Pet's name", required: true, type: "short_text" },
    { id: "age", label: "Pet's age", required: true, type: "number", integer: true, min: 0 },
    { id: "email", label: "Email", required: true, type: "email" },
  ],
});

const messages = (r: ReturnType<typeof checkSubmission>) =>
  r.success ? [] : r.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

describe("checkSubmission: generated", () => {
  const sent = logicForm.chain((d) => fc.tuple(fc.constant(d), answersFor(d), hiddenValues));

  it("accepts answers to the path alone, even when every question is required", () => {
    const required = logicForm
      .map((d) => ({ ...d, questions: d.questions.map((q) => ({ ...q, required: true })) }))
      .chain((d) => fc.tuple(fc.constant(d), answersFor(d), hiddenValues));
    fc.assert(
      fc.property(required, ([d, all, hidden]) => {
        const route = walk(d, all, hidden);
        const r = checkSubmission(d, { answers: route.answers, hidden });
        expect(messages(r)).toEqual([]);
        expect(r.success && r.data.path).toEqual(route.path);
      }),
    );
  });

  it("matches the walk, and drops answers to questions off the path", () => {
    fc.assert(
      fc.property(sent, ([d, all, hidden]) => {
        const r = checkSubmission(d, { answers: all, hidden });
        const w = walk(d, all, hidden);
        expect(r.success).toBe(true);
        if (!r.success) return;
        expect(r.data.path).toEqual(w.path);
        expect(r.data.ending).toEqual(w.ending);
        expect(r.data.variables).toEqual(w.variables);
        expect(Object.keys(r.data.answers).every((id) => w.path.includes(id))).toBe(true);
      }),
    );
  });
});

describe("checkSubmission", () => {
  it("does not require questions the path skipped, and drops their answers", () => {
    const r = checkSubmission(def, {
      answers: { pet: "no", name: 42, age: "old", email: "a@b.co" },
    });
    expect(messages(r)).toEqual([]);
    expect(r.success && r.data).toMatchObject({
      answers: { pet: "no", email: "a@b.co" },
      path: ["pet", "email"],
    });
  });

  it("requires and checks the questions on the path", () => {
    expect(messages(checkSubmission(def, { answers: { pet: "yes", email: "a@b.co" } }))).toEqual([
      `answers.name: ${REQUIRED_MESSAGE}`,
      `answers.age: ${REQUIRED_MESSAGE}`,
    ]);
    expect(
      messages(
        checkSubmission(def, { answers: { pet: "yes", name: "Rex", age: -1, email: "a@b.co" } }),
      ),
    ).toEqual(["answers.age: Enter 0 or more."]);
  });

  it("walks with valid answers only, so a bad answer cannot pick the path", () => {
    // "maybe" is not an option: treated as unanswered for the walk, then refused.
    const r = checkSubmission(def, { answers: { pet: "maybe", email: "a@b.co" } });
    expect(r.success).toBe(false);
    expect(messages(r)).toContain("answers.pet: Pick one of the options.");
  });

  it("refuses answers that are not an object or name an unknown question", () => {
    expect(checkSubmission(def, { answers: [] }).success).toBe(false);
    expect(
      messages(checkSubmission(def, { answers: { pet: "no", email: "a@b.co", x: 1 } })),
    ).toEqual(["answers.x: This form has no such question."]);
  });

  it("keeps the form's hidden fields, drops others and refuses bad values", () => {
    const answers = { pet: "no", email: "a@b.co" };
    const r = checkSubmission(def, { answers, hidden: { src: " ads ", other: "x" } });
    expect(r.success && r.data.hidden).toEqual({ src: "ads" });
    expect(
      checkSubmission(def, { answers, hidden: { src: "x".repeat(L.hiddenChars + 1) } }).success,
    ).toBe(false);
    expect(checkSubmission(def, { answers, hidden: { src: "a\nb" } }).success).toBe(false);
    expect(checkSubmission(def, { answers, hidden: { src: 5 } }).success).toBe(false);
    expect(checkSubmission(def, { answers, hidden: "src=ads" }).success).toBe(false);
    expect(checkSubmission(def, { answers }).success).toBe(true);
  });
});

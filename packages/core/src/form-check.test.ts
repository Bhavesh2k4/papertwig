import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answerFor, definition, wrongAnswerFor } from "./form.arbitraries.ts";
import type { FormDefinition } from "./form.ts";
import { buildAnswerValidator, readAnswers } from "./form-answers.ts";
import { answerProblem, validAnswers } from "./form-check.ts";
import type { Question } from "./form-questions.ts";
import { jsonBytes, FORM_LIMITS as L, REQUIRED_MESSAGE } from "./form-rules.ts";
import { checkSubmission } from "./form-submission.ts";

/** A phone number as people type it: "+44 2079460000". */
const spaced = (v: unknown): unknown => {
  if (typeof v === "string" && v.startsWith("+")) return `${v.slice(0, 3)} ${v.slice(3)}`;
  if (typeof v === "object" && v !== null && !Array.isArray(v)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spaced(x)]));
  }
  return v;
};

/** An object answer (address, contact, matrix) with its first part left out. */
const partial = (v: unknown): unknown =>
  typeof v === "object" && v !== null && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).slice(1))
    : v;

/** Any value a visitor's browser could hold: valid, wrong, blank or junk. */
function anyValue(q: Question): fc.Arbitrary<unknown> {
  return fc.oneof(
    answerFor(q),
    answerFor(q).map(spaced),
    answerFor(q).map(partial),
    wrongAnswerFor(q),
    fc.constantFrom(undefined, null, "", "   ", [], {}),
    fc.anything(),
  );
}

const formWithValues = definition.chain((def) =>
  fc.tuple(...def.questions.map(anyValue)).map((values) => ({
    def,
    raw: Object.fromEntries(def.questions.map((q, i) => [q.id, values[i]])),
  })),
);

const serverAccepts = (def: FormDefinition, q: Question, value: unknown) =>
  buildAnswerValidator(def, new Set([q.id])).safeParse({ [q.id]: value }).success;

describe("form-check agrees with the server's Zod validator", () => {
  it("gives the same verdict on every question", () => {
    fc.assert(
      fc.property(formWithValues, ({ def, raw }) => {
        for (const q of def.questions) {
          const value = raw[q.id];
          expect(answerProblem(q, value) === null, `${q.type}: ${JSON.stringify(value)}`).toBe(
            serverAccepts(def, q, value),
          );
        }
      }),
      { numRuns: 300 },
    );
  });

  it("keeps exactly what readAnswers keeps, with the same values", () => {
    fc.assert(
      fc.property(formWithValues, ({ def, raw }) => {
        expect(validAnswers(def, raw)).toEqual(readAnswers(def, raw));
      }),
      { numRuns: 300 },
    );
  });
});

describe("more answers than one response holds", () => {
  const texts = Array.from({ length: 7 }, (_, k) => `t${k}`);
  const def = {
    layout: "steps",
    questions: texts.map((id) => ({ id, type: "long_text", label: id, required: false })),
  } as FormDefinition;
  const full = Object.fromEntries(texts.map((id) => [id, "x".repeat(L.longAnswerChars)]));

  it("are refused by the server, and never turned into none on the way", () => {
    expect(jsonBytes(full)).toBeGreaterThan(L.answerBytes);
    // The visitor's browser keeps them all, so it can say what is wrong.
    expect(validAnswers(def, full)).toEqual(full);
    expect(checkSubmission(def, { answers: full }).success).toBe(false);
    expect(checkSubmission(def, { answers: { ...full, t0: "short" } }).success).toBe(true);
  });
});

describe("answerProblem", () => {
  const q = (extra: Partial<Question> & Pick<Question, "type">) =>
    ({ id: "q", label: "Q", required: false, ...extra }) as Question;

  it("asks for required answers and lets optional ones stay blank", () => {
    expect(answerProblem(q({ type: "short_text", required: true }), "  ")).toBe(REQUIRED_MESSAGE);
    expect(answerProblem(q({ type: "short_text" }), "  ")).toBeNull();
    expect(answerProblem(q({ type: "file_upload", required: true }), [])).toBe(REQUIRED_MESSAGE);
  });

  it("refuses fewer characters than asked for, not counting spaces around them", () => {
    expect(answerProblem(q({ type: "short_text", minLength: 3 }), "ab ")).toBe(
      "Use 3 characters or more.",
    );
    expect(answerProblem(q({ type: "short_text", minLength: 3 }), "abc")).toBeNull();
    expect(answerProblem(q({ type: "short_text", minLength: 3 }), "")).toBeNull();
  });

  it("takes 0 as an answer, not as blank", () => {
    expect(answerProblem(q({ type: "nps", required: true }), 0)).toBeNull();
  });

  it("refuses a number typed as text and accepts phones with spaces", () => {
    expect(answerProblem(q({ type: "number", integer: false } as Question), "5")).toBe(
      "Enter a number.",
    );
    expect(answerProblem(q({ type: "phone" }), "+44 20 7946 0000")).toBeNull();
  });

  it("refuses junk input objects as a whole", () => {
    const def: FormDefinition = { layout: "single", questions: [q({ type: "short_text" })] };
    expect(validAnswers(def, ["a"])).toEqual({});
    expect(validAnswers(def, null)).toEqual({});
    expect(validAnswers(def, { q: "x".repeat(70_000) })).toEqual({});
  });
});

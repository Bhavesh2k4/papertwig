import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { filledForm, wrongAnswerFor } from "./form.arbitraries.ts";
import type { FormDefinition } from "./form.ts";
import { buildAnswerValidator } from "./form-answers.ts";
import type { Question } from "./form-questions.ts";
import { FORM_LIMITS as L, REQUIRED_MESSAGE } from "./form-rules.ts";

const form = (...questions: Question[]): FormDefinition => ({ layout: "single", questions });
const q = <T extends Question>(extra: Omit<T, "id" | "label" | "required"> & Partial<Question>) =>
  ({ id: "q", label: "Question", required: false, ...extra }) as T;
const check = (def: FormDefinition, answers: unknown, shown?: ReadonlySet<string>) =>
  buildAnswerValidator(def, shown).safeParse(answers);

describe("answers: generated", () => {
  it("accepts generated valid answers and keeps them through a JSON round trip", () => {
    fc.assert(
      fc.property(filledForm, ({ def, answers }) => {
        const r = check(def, answers);
        expect(r.error).toBeUndefined();
        expect(JSON.parse(JSON.stringify(r.data))).toEqual(r.data);
      }),
    );
  });

  it("refuses a wrong answer to any question", () => {
    const withWrong = filledForm
      .filter(({ def }) => def.questions.length > 0)
      .chain(({ def, answers }) =>
        fc.nat({ max: def.questions.length - 1 }).chain((i) => {
          const target = def.questions[i] as Question;
          return wrongAnswerFor(target).map((wrong) => ({
            def,
            answers: { ...answers, [target.id]: wrong },
          }));
        }),
      );
    fc.assert(
      fc.property(withWrong, ({ def, answers }) => {
        expect(check(def, answers).success).toBe(false);
      }),
    );
  });

  it("refuses a missing answer to a required question", () => {
    const withRequired = filledForm.filter(({ def }) => def.questions.some((x) => x.required));
    fc.assert(
      fc.property(withRequired, ({ def, answers }) => {
        const target = def.questions.find((x) => x.required);
        if (!target) return;
        const { [target.id]: _, ...rest } = answers;
        const r = check(def, rest);
        expect(r.error?.issues).toContainEqual(
          expect.objectContaining({ message: REQUIRED_MESSAGE, path: [target.id] }),
        );
      }),
    );
  });

  it("refuses an answer to a question the form does not have", () => {
    fc.assert(
      fc.property(filledForm, ({ def, answers }) => {
        expect(check(def, { ...answers, NOT_A_QUESTION: "x" }).success).toBe(false);
      }),
    );
  });

  it("drops answers to questions not shown, and never requires them", () => {
    fc.assert(
      fc.property(filledForm, fc.infiniteStream(fc.boolean()), ({ def, answers }, coin) => {
        const shown = new Set(def.questions.filter(() => coin.next().value).map((x) => x.id));
        // All answers sent: the hidden ones are dropped.
        const r = check(def, answers, shown);
        expect(r.error).toBeUndefined();
        expect(Object.keys(r.data ?? {}).every((id) => shown.has(id))).toBe(true);
        // Only shown answers sent: hidden required questions are not demanded.
        const onlyShown = Object.fromEntries(
          Object.entries(answers).filter(([id]) => shown.has(id)),
        );
        expect(check(def, onlyShown, shown).success).toBe(true);
      }),
    );
  });
});

describe("answers: examples", () => {
  it("treats blank text, null and empty lists as no answer", () => {
    const optional = form(q({ type: "short_text" }));
    expect(check(optional, { q: "   " }).data).toEqual({});
    expect(check(optional, { q: null }).data).toEqual({});
    const required = form(q({ type: "short_text", required: true }));
    expect(check(required, { q: "   " }).error?.issues[0]?.message).toBe(REQUIRED_MESSAGE);
    const files = form(
      q({ type: "file_upload", required: true, maxFiles: 2, maxFileBytes: 10, kinds: ["pdf"] }),
    );
    expect(check(files, { q: [] }).error?.issues[0]?.message).toBe(REQUIRED_MESSAGE);
  });

  it("trims text answers", () => {
    expect(check(form(q({ type: "short_text" })), { q: "  hi  " }).data).toEqual({ q: "hi" });
  });

  it("wants the fewest characters after trimming, but lets an optional answer stay blank", () => {
    const def = form(q({ type: "short_text", minLength: 3 }));
    expect(check(def, { q: " ab " }).error?.issues[0]?.message).toBe("Use 3 characters or more.");
    expect(check(def, { q: "abc" }).success).toBe(true);
    expect(check(def, { q: "" }).data).toEqual({});
  });

  it("stores phone numbers in E.164 and refuses numbers without a country code", () => {
    const def = form(q({ type: "phone" }));
    expect(check(def, { q: "+44 (20) 7946-0000" }).data).toEqual({ q: "+442079460000" });
    expect(check(def, { q: "020 7946 0000" }).success).toBe(false);
  });

  it("refuses impossible dates and accepts 29 February in a leap year", () => {
    const def = form(q({ type: "date" }));
    expect(check(def, { q: "2028-02-29" }).success).toBe(true);
    expect(check(def, { q: "2026-02-29" }).success).toBe(false);
  });

  it("asks for required address parts only when the address is answered", () => {
    const def = form(
      q({ type: "address", parts: { line1: "required", line2: "optional", country: "required" } }),
    );
    expect(check(def, {}).data).toEqual({});
    expect(check(def, { q: { line2: "Flat 2" } }).success).toBe(false);
    expect(check(def, { q: { line1: "1 High St", country: "GB", line2: " " } }).data).toEqual({
      q: { line1: "1 High St", country: "GB" },
    });
    expect(check(def, { q: { line1: "1 High St", country: "GB", city: "Leeds" } }).success).toBe(
      false,
    );
  });

  it("requires every row of a required matrix and allows some rows of an optional one", () => {
    const rows = [
      { id: "r1", label: "Speed" },
      { id: "r2", label: "Price" },
    ];
    const columns = [
      { id: "c1", label: "Bad" },
      { id: "c2", label: "Good" },
    ];
    const optional = form(q({ type: "matrix", rows, columns, multiple: false }));
    expect(check(optional, { q: { r1: "c2" } }).success).toBe(true);
    const required = form(q({ type: "matrix", rows, columns, multiple: false, required: true }));
    expect(check(required, { q: { r1: "c2" } }).success).toBe(false);
    expect(check(required, { q: { r1: "c2", r2: "c1" } }).success).toBe(true);
  });

  it("requires a ranking to place every option exactly once", () => {
    const options = [
      { id: "a", label: "A" },
      { id: "b", label: "B" },
      { id: "c", label: "C" },
    ];
    const def = form(q({ type: "ranking", options }));
    expect(check(def, { q: ["c", "a", "b"] }).success).toBe(true);
    expect(check(def, { q: ["c", "a"] }).success).toBe(false);
    expect(check(def, { q: ["c", "a", "a"] }).success).toBe(false);
  });

  it("accepts slider values on a decimal step despite floating-point error", () => {
    const def = form(q({ type: "slider", min: 0, max: 1, step: 0.1 }));
    expect(check(def, { q: 0.1 + 0.2 }).success).toBe(true);
    expect(check(def, { q: 0.35 }).success).toBe(false);
  });

  it("refuses text containing U+0000, which Postgres jsonb cannot store", () => {
    expect(check(form(q({ type: "long_text" })), { q: "a\u0000b" }).success).toBe(false);
  });

  it("refuses answers over the total size limit even when each answer fits", () => {
    const def = form(...Array.from({ length: 8 }, (_, i) => q({ type: "long_text", id: `q${i}` })));
    const answers = Object.fromEntries(
      def.questions.map((x) => [x.id, "x".repeat(L.longAnswerChars)]),
    );
    const r = check(def, answers);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("These answers are too long to send.");
  });

  it("refuses input that is not an object", () => {
    const def = form(q({ type: "short_text" }));
    for (const bad of [null, "x", 1, ["x"]]) expect(check(def, bad).success).toBe(false);
  });

  it("does not let an answer key reach Object.prototype", () => {
    const def = form(q({ type: "short_text" }));
    const r = check(def, JSON.parse('{"__proto__": {"polluted": true}}'));
    expect(r.success).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

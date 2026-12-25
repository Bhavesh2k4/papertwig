import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { definition, question } from "./form.arbitraries.ts";
import { ANONYMOUS_PROBLEM, FormDefinition, FormDraft, formProblems } from "./form.ts";
import { Question } from "./form-questions.ts";
import { isSafeId, FORM_LIMITS as L, MAX_FILE_BYTES, QUESTION_TYPES } from "./form-rules.ts";
import { PLANS } from "./plans.ts";

const ok = (v: unknown) => FormDefinition.safeParse(v).success;
const okQ = (v: unknown) => Question.safeParse(v).success;
const base = { id: "q1", label: "Question", required: false };
const opts = (n: number, len = 5) =>
  Array.from({ length: n }, (_, i) => ({ id: `o${i}`, label: "x".repeat(len) }));

describe("FormDefinition: generated", () => {
  it("accepts every generated valid definition", () => {
    fc.assert(
      fc.property(definition, (def) => {
        expect(FormDefinition.safeParse(def).error).toBeUndefined();
      }),
    );
  });

  it("generates every question type", () => {
    const seen = new Set(fc.sample(question, 2_000).map((q) => q.type));
    expect([...seen].sort()).toEqual([...QUESTION_TYPES].sort());
  });

  it("refuses a duplicate question id", () => {
    const two = definition.filter((d) => d.questions.length >= 2);
    fc.assert(
      fc.property(two, (def) => {
        const [a, b, ...rest] = def.questions;
        if (!a || !b) return;
        expect(ok({ ...def, questions: [a, { ...b, id: a.id }, ...rest] })).toBe(false);
      }),
    );
  });

  it("refuses an unknown type or an extra key on any question", () => {
    fc.assert(
      fc.property(question, (q) => {
        expect(okQ({ ...q, type: "video" })).toBe(false);
        expect(okQ({ ...q, colour: "red" })).toBe(false);
        expect(ok({ layout: "single", questions: [q], theme: "dark" })).toBe(false);
      }),
    );
  });

  it("refuses an unsafe id, an empty label or a label with a line break on any question", () => {
    fc.assert(
      fc.property(
        question,
        fc.constantFrom("", "__proto__", "constructor", "toString", "Q1", "a b", "x".repeat(33)),
        (q, bad) => {
          expect(okQ({ ...q, id: bad })).toBe(false);
          expect(okQ({ ...q, label: "   " })).toBe(false);
          expect(okQ({ ...q, label: "two\nlines" })).toBe(false);
          expect(okQ({ ...q, label: "x".repeat(L.labelChars + 1) })).toBe(false);
        },
      ),
    );
  });

  it("refuses duplicate option, row or column ids", () => {
    const listed = question.filter((q) => "options" in q || q.type === "matrix");
    fc.assert(
      fc.property(listed, (q) => {
        if (q.type === "matrix") {
          const [c] = q.columns;
          if (c) expect(okQ({ ...q, columns: [...q.columns, c] })).toBe(false);
          const [r] = q.rows;
          if (r) expect(okQ({ ...q, rows: [...q.rows, r] })).toBe(false);
        } else if ("options" in q) {
          const [o] = q.options;
          if (o) expect(okQ({ ...q, options: [...q.options, o] })).toBe(false);
        }
      }),
    );
  });
});

describe("Question: settings", () => {
  it("allows line breaks in help text but no other control characters", () => {
    const e = { ...base, type: "email" };
    expect(okQ({ ...e, help: "First line\nSecond line" })).toBe(true);
    expect(okQ({ ...e, help: "bell\u0007" })).toBe(false);
    expect(okQ({ ...e, help: "x".repeat(L.helpChars + 1) })).toBe(false);
  });

  it("refuses empty or oversized option lists", () => {
    expect(okQ({ ...base, type: "single_choice", options: [] })).toBe(false);
    expect(okQ({ ...base, type: "single_choice", options: opts(L.options) })).toBe(true);
    expect(okQ({ ...base, type: "single_choice", options: opts(L.options + 1) })).toBe(false);
    expect(okQ({ ...base, type: "dropdown", options: opts(L.dropdownOptions) })).toBe(true);
    expect(okQ({ ...base, type: "dropdown", options: opts(L.dropdownOptions + 1) })).toBe(false);
    expect(okQ({ ...base, type: "ranking", options: opts(1) })).toBe(false);
    expect(okQ({ ...base, type: "ranking", options: opts(L.rankingOptions + 1) })).toBe(false);
    expect(okQ({ ...base, type: "single_choice", options: opts(1, L.optionChars + 1) })).toBe(
      false,
    );
  });

  it("refuses matrices outside 1-20 rows and 2-7 columns", () => {
    const m = (rows: number, columns: number) => ({
      ...base,
      type: "matrix",
      rows: opts(rows),
      columns: opts(columns),
      multiple: false,
    });
    expect(okQ(m(1, 2))).toBe(true);
    expect(okQ(m(L.matrixRows, L.matrixColumns))).toBe(true);
    expect(okQ(m(0, 2))).toBe(false);
    expect(okQ(m(1, 1))).toBe(false);
    expect(okQ(m(L.matrixRows + 1, 2))).toBe(false);
    expect(okQ(m(1, L.matrixColumns + 1))).toBe(false);
  });

  it("refuses ranges whose lowest value is above the highest", () => {
    expect(okQ({ ...base, type: "number", integer: false, min: 5, max: 4 })).toBe(false);
    expect(okQ({ ...base, type: "number", integer: false, min: 5, max: 5 })).toBe(true);
    expect(okQ({ ...base, type: "number", integer: false, min: Number.POSITIVE_INFINITY })).toBe(
      false,
    );
    for (const type of ["short_text", "long_text"]) {
      expect(okQ({ ...base, type, minLength: 6, maxLength: 5 })).toBe(false);
      expect(okQ({ ...base, type, minLength: 5, maxLength: 5 })).toBe(true);
    }
    expect(okQ({ ...base, type: "date", min: "2027-01-01", max: "2026-01-01" })).toBe(false);
    expect(okQ({ ...base, type: "date", min: "2026-02-30" })).toBe(false);
    const mc = { ...base, type: "multiple_choice", options: opts(3) };
    expect(okQ({ ...mc, minPicks: 3, maxPicks: 2 })).toBe(false);
    expect(okQ({ ...mc, maxPicks: 4 })).toBe(false);
    expect(okQ({ ...mc, minPicks: 0 })).toBe(false);
  });

  it("refuses sliders that do not split into whole steps", () => {
    const s = (min: number, max: number, step: number) =>
      okQ({ ...base, type: "slider", min, max, step });
    expect(s(0, 1, 0.1)).toBe(true);
    expect(s(0, 10, 3)).toBe(false);
    expect(s(0, 10, 0)).toBe(false);
    expect(s(10, 0, 1)).toBe(false);
    expect(s(0, L.sliderSteps + 1, 1)).toBe(false);
  });

  it("refuses scales outside their ranges", () => {
    expect(okQ({ ...base, type: "rating", scale: 2 })).toBe(false);
    expect(okQ({ ...base, type: "rating", scale: 11 })).toBe(false);
    expect(okQ({ ...base, type: "opinion_scale", start: 2, end: 5 })).toBe(false);
    expect(okQ({ ...base, type: "opinion_scale", start: 0, end: 11 })).toBe(false);
  });

  it("refuses address and contact questions with no parts or unknown parts", () => {
    expect(okQ({ ...base, type: "address", parts: {} })).toBe(false);
    expect(okQ({ ...base, type: "address", parts: { planet: "required" } })).toBe(false);
    expect(okQ({ ...base, type: "contact", parts: { email: "always" } })).toBe(false);
  });

  it("caps file uploads by count, size and kind", () => {
    const f = { ...base, type: "file_upload", maxFiles: 1, maxFileBytes: 1_000, kinds: ["pdf"] };
    expect(okQ(f)).toBe(true);
    expect(okQ({ ...f, maxFiles: L.filesPerQuestion + 1 })).toBe(false);
    expect(okQ({ ...f, maxFileBytes: MAX_FILE_BYTES + 1 })).toBe(false);
    expect(okQ({ ...f, kinds: [] })).toBe(false);
    expect(okQ({ ...f, kinds: ["pdf", "pdf"] })).toBe(false);
    expect(okQ({ ...f, kinds: ["exe"] })).toBe(false);
    expect(MAX_FILE_BYTES).toBe(Math.max(...Object.values(PLANS).map((p) => p.limits.fileBytes)));
  });

  it("refuses a picture option without a valid image id", () => {
    const p = { ...base, type: "picture_choice", multiple: false };
    expect(
      okQ({
        ...p,
        options: [{ id: "a", label: "A", imageId: "019b0000-0000-7000-8000-000000000000" }],
      }),
    ).toBe(true);
    expect(okQ({ ...p, options: [{ id: "a", label: "A", imageId: "../etc/passwd" }] })).toBe(false);
    // A draft may wait for its picture; a definition (what publish needs) may not.
    const waiting = { ...p, id: "q1", options: [{ id: "a", label: "A" }] };
    expect(okQ(waiting)).toBe(true);
    expect(ok({ layout: "steps", questions: [waiting] })).toBe(false);
  });
});

describe("FormDefinition: limits", () => {
  it("accepts an empty draft", () => {
    expect(ok({ layout: "steps", questions: [] })).toBe(true);
  });

  it("refuses more than the question limit", () => {
    const qs = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...base, id: `q${i}`, type: "email" }));
    expect(ok({ layout: "single", questions: qs(L.questions) })).toBe(true);
    expect(ok({ layout: "single", questions: qs(L.questions + 1) })).toBe(false);
  });

  it("refuses a definition over the size limit even when each part is within its own", () => {
    const big = Array.from({ length: 10 }, (_, i) => ({
      ...base,
      id: `q${i}`,
      type: "dropdown",
      options: opts(L.dropdownOptions, L.optionChars),
    }));
    const r = FormDefinition.safeParse({ layout: "single", questions: big });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toContain("This form is too large to save.");
  });

  it("refuses an unknown layout", () => {
    expect(ok({ layout: "grid", questions: [] })).toBe(false);
  });

  it("isSafeId refuses names Object already has, and nothing else that fits the pattern", () => {
    expect(isSafeId("__proto__")).toBe(false);
    expect(isSafeId("constructor")).toBe(false);
    expect(isSafeId("tostring")).toBe(true); // ids are lower-case; Object's is toString
    expect(isSafeId("q-1_a")).toBe(true);
  });
});

describe("anonymous forms", () => {
  const form = (type: string, anonymous?: true) => ({
    layout: "single",
    questions: [{ ...base, type }],
    ...(anonymous ? { settings: { anonymous } } : {}),
  });

  it("cannot be published with a question that asks who someone is, but can be saved", () => {
    for (const type of ["email", "phone", "contact", "address", "signature"]) {
      const def = question.filter((q) => q.type === type);
      const [q] = fc.sample(def, 1);
      const draft = FormDraft.parse({
        layout: "single",
        questions: [{ ...q, showIf: undefined, rules: undefined, section: undefined }],
        settings: { anonymous: true },
      });
      expect(formProblems(draft)).toEqual([
        { path: ["questions", 0, "type"], message: ANONYMOUS_PROBLEM },
      ]);
    }
  });

  it("keeps every other question, and the same question on a form that is not anonymous", () => {
    expect(ok(form("short_text", true))).toBe(true);
    expect(ok(form("long_text", true))).toBe(true);
    expect(ok(form("email"))).toBe(true);
  });
});

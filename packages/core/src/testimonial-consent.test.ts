import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import { buildAnswerValidator } from "./form-answers.ts";
import { answerProblem, validAnswers } from "./form-check.ts";
import { blankQuestion, TESTIMONIAL_CONSENT_LABEL, TYPE_NAMES } from "./form-edit.ts";
import { kindOf, OPERATORS, walk } from "./form-logic.ts";
import { Question } from "./form-questions.ts";
import { isRecallable } from "./form-recall.ts";
import { REQUIRED_MESSAGE } from "./form-rules.ts";
import { answerSummary, answerView } from "./inbox.ts";
import { answerCell } from "./response-export.ts";

// Phase 8 slice 5a: the testimonial permission question, a box the visitor ticks.

const consent = (required = false) =>
  Question.parse({ id: "ok", type: "testimonial_consent", label: "You may publish it.", required });

describe("the testimonial permission question", () => {
  it("starts with its statement and is optional; it takes no settings", () => {
    const q = blankQuestion("testimonial_consent", "q1");
    expect(q).toEqual({
      id: "q1",
      type: "testimonial_consent",
      label: TESTIMONIAL_CONSENT_LABEL,
      required: false,
    });
    expect(Question.safeParse(q).success).toBe(true);
    expect(TYPE_NAMES.testimonial_consent).toBe("Testimonial permission");
    expect(Question.safeParse({ ...q, options: [] }).success).toBe(false);
  });

  it("takes only a tick: true, never false, yes or 1", () => {
    for (const q of [consent(false), consent(true)]) {
      expect(answerProblem(q, true)).toBeNull();
      for (const wrong of [false, "yes", "true", 1, ["true"], { yes: true }]) {
        expect(answerProblem(q, wrong), String(wrong)).toBe("Tick the box, or leave it.");
      }
    }
  });

  it("left unticked is no answer: fine when optional, refused when required", () => {
    expect(answerProblem(consent(false), undefined)).toBeNull();
    expect(answerProblem(consent(true), undefined)).toBe(REQUIRED_MESSAGE);
    const def = FormDefinition.parse({ layout: "single", questions: [consent(true)] });
    expect(buildAnswerValidator(def).safeParse({}).success).toBe(false);
    expect(buildAnswerValidator(def).safeParse({ ok: true }).data).toEqual({ ok: true });
    expect(buildAnswerValidator(def).safeParse({ ok: false }).success).toBe(false);
    expect(validAnswers(def, { ok: true })).toEqual({ ok: true });
    expect(validAnswers(def, { ok: "yes" })).toEqual({});
  });

  it("in logic is answered or not, so a later question can show only when ticked", () => {
    expect(kindOf(consent())).toBe("presence");
    expect(OPERATORS.presence).toEqual(["answered", "not_answered"]);
    const def = FormDefinition.parse({
      layout: "steps",
      questions: [
        consent(),
        {
          id: "words",
          type: "long_text",
          label: "Your words",
          required: false,
          showIf: {
            match: "all",
            conditions: [{ left: { answer: "ok" }, op: "answered" }],
          },
        },
      ],
    });
    expect(walk(def, {}).path).toEqual(["ok"]);
    expect(walk(def, { ok: true }).path).toEqual(["ok", "words"]);
  });

  it("reads as Ticked to the owner and in the export, and cannot be recalled", () => {
    const q = consent();
    expect(answerView(q, true)).toEqual({ kind: "text", text: "Ticked" });
    expect(answerSummary(q, true)).toBe("Ticked");
    expect(answerSummary(q, undefined)).toBe("");
    expect(answerCell(q, true, new Map())).toBe("Ticked");
    expect(isRecallable(q)).toBe(false);
  });
});

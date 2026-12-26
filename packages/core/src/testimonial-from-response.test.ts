import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import { blankQuestion } from "./form-edit.ts";
import type { QuestionType } from "./form-rules.ts";
import { TESTIMONIAL_NAME_MAX, TESTIMONIAL_TEXT_MAX } from "./testimonial.ts";
import {
  FROM_RESPONSE_ERRORS,
  ResponsePicks,
  responseFields,
  testimonialFromPicks,
} from "./testimonial-from-response.ts";

// Phase 8 slice 5b: a response made into a testimonial.

const q = (type: QuestionType, id: string, label: string, extra: object = {}) => ({
  ...blankQuestion(type, id),
  label,
  ...extra,
});

const def = (...questions: object[]) => FormDefinition.parse({ layout: "single", questions });

const usualName = q("short_text", "who", "Your name");
const usual = def(
  q("long_text", "words", "What did you like?"),
  usualName,
  q("short_text", "job", "Your role"),
  q("rating", "stars", "How many stars?"),
  q("testimonial_consent", "ok", "You may publish it."),
);
const answers = { words: "  Lovely tool.  ", who: "Ada", job: "Engineer", stars: 5, ok: true };
const picks = { text: ["words"], name: "who", role: "job", rating: "stars" };

describe("responseFields", () => {
  it("knows whether the version asked for permission and whether it was ticked", () => {
    expect(responseFields(usual, answers)).toMatchObject({ asked: true, consented: true });
    const { ok: _, ...unticked } = answers;
    expect(responseFields(usual, unticked)).toMatchObject({ asked: true, consented: false });
    expect(responseFields(usual, { ...answers, ok: "yes" }).consented).toBe(false);
    const none = def(q("long_text", "words", "What did you like?"));
    expect(responseFields(none, { words: "Hi" })).toMatchObject({
      asked: false,
      consented: false,
    });
  });

  it("offers each answer that fits a field, trimmed, and guesses the clear ones", () => {
    const f = responseFields(usual, answers);
    expect(f.choices.text).toEqual([
      { questionId: "words", label: "What did you like?", value: "Lovely tool." },
      { questionId: "who", label: "Your name", value: "Ada" },
      { questionId: "job", label: "Your role", value: "Engineer" },
    ]);
    expect(f.choices.rating).toEqual([
      { questionId: "stars", label: "How many stars?", value: "5" },
    ]);
    expect(f.guess).toEqual(picks);
  });

  it("takes a name from a contact question, and guesses it when there is one", () => {
    const d = def(
      q("contact", "c", "How can we reach you?"),
      q("testimonial_consent", "ok", "You may publish it."),
    );
    const f = responseFields(d, { c: { name: " Grace ", email: "g@example.com" }, ok: true });
    expect(f.choices.name).toEqual([
      { questionId: "c", label: "How can we reach you?", value: "Grace" },
    ]);
    expect(f.guess.name).toBe("c");
    expect(responseFields(d, { c: { email: "g@example.com" }, ok: true }).choices.name).toEqual([]);
  });

  it("guesses nothing that is not clear", () => {
    const d = def(
      q("long_text", "a", "What did you like?"),
      q("long_text", "b", "What could be better?"),
      q("short_text", "co", "Company name"),
      q("rating", "r1", "Stars?"),
      q("rating", "r2", "Stars for support?"),
    );
    const f = responseFields(d, { a: "x", b: "y", co: "Acme", r1: 4, r2: 5 });
    expect(f.guess.text).toBeUndefined();
    expect(f.guess.name).toBeUndefined();
    expect(f.guess.rating).toBeUndefined();
    // "Company" reads as a role (where they work), never as their name.
    expect(f.guess.role).toBe("co");
  });

  it("takes a rating only from a 5-star question, as a whole number from 1 to 5", () => {
    const d = def(q("rating", "ten", "Out of ten?", { scale: 10 }), q("rating", "five", "Stars?"));
    expect(responseFields(d, { ten: 4, five: 3 }).choices.rating).toEqual([
      { questionId: "five", label: "Stars?", value: "3" },
    ]);
    for (const wrong of [0, 6, 2.5, "4", null]) {
      expect(responseFields(d, { five: wrong }).choices.rating, String(wrong)).toEqual([]);
    }
  });

  it("skips empty answers and questions not answered", () => {
    const f = responseFields(usual, { words: "   ", stars: 5, ok: true });
    expect(f.choices.text).toEqual([]);
    expect(f.choices.name).toEqual([]);
    expect(f.guess).toEqual({ rating: "stars" });
  });
});

describe("testimonialFromPicks", () => {
  it("uses each picked answer exactly as given; no role is none", () => {
    expect(testimonialFromPicks(usual, answers, picks)).toEqual({
      ok: true,
      content: { rating: 5, text: "Lovely tool.", name: "Ada", role: "Engineer" },
    });
    expect(testimonialFromPicks(usual, answers, { ...picks, role: "" })).toEqual({
      ok: true,
      content: { rating: 5, text: "Lovely tool.", name: "Ada", role: "" },
    });
  });

  it("joins several answers as paragraphs, in the form's order, each once", () => {
    const d = def(q("long_text", "a", "Before?"), q("long_text", "b", "After?"), usualName);
    const said = { a: " Chaos. ", b: "Calm.\nTruly.", who: "Ada" };
    const chosen = { text: ["b", "a", "b"], name: "who", role: "", rating: "" };
    expect(testimonialFromPicks(d, said, chosen)).toMatchObject({
      ok: true,
      content: { text: "Chaos.\n\nCalm.\nTruly." },
    });
    const half = "x".repeat(TESTIMONIAL_TEXT_MAX / 2);
    expect(testimonialFromPicks(d, { ...said, a: half, b: half }, chosen)).toEqual({
      ok: false,
      message:
        "Together, those answers are longer than a testimonial's words can be (2,000 characters). Choose fewer.",
    });
  });

  it("has no stars without a rating, as when the form asked none", () => {
    const { stars: _, ...unrated } = answers;
    expect(testimonialFromPicks(usual, unrated, { ...picks, rating: "" })).toEqual({
      ok: true,
      content: { rating: null, text: "Lovely tool.", name: "Ada", role: "Engineer" },
    });
    expect(testimonialFromPicks(usual, unrated, picks)).toMatchObject({ ok: false });
  });

  it("refuses a pick that is not one of this response's fitting answers", () => {
    for (const wrong of [
      { ...picks, text: ["nope"] },
      { ...picks, text: ["words", "nope"] },
      { ...picks, text: ["stars"] },
      { ...picks, text: [] },
      { ...picks, rating: "words" },
      { ...picks, name: "ok" },
      { ...picks, name: "" },
    ]) {
      expect(testimonialFromPicks(usual, answers, wrong), JSON.stringify(wrong)).toEqual({
        ok: false,
        message: FROM_RESPONSE_ERRORS.stale,
      });
    }
    const { who: _, ...noName } = answers;
    expect(testimonialFromPicks(usual, noName, picks).ok).toBe(false);
  });

  it("refuses an answer longer than a testimonial's field, naming the question", () => {
    expect(
      testimonialFromPicks(
        usual,
        { ...answers, words: "x".repeat(TESTIMONIAL_TEXT_MAX + 1) },
        picks,
      ),
    ).toEqual({
      ok: false,
      message: `Their answer to “What did you like?” is longer than a testimonial's words can be (2,000 characters).`,
    });
    const name = testimonialFromPicks(
      usual,
      { ...answers, who: "x".repeat(TESTIMONIAL_NAME_MAX + 1) },
      picks,
    );
    expect(name.ok === false && name.message).toContain("“Your name” is longer than a name");
  });
});

describe("ResponsePicks", () => {
  const ids = {
    formId: "0190a0a0-0000-7000-8000-000000000001",
    responseId: "0190a0a0-0000-7000-8000-000000000002",
  };

  it("takes question ids; a missing role or rating is none", () => {
    expect(ResponsePicks.parse({ ...ids, text: ["a"], name: "b" })).toEqual({
      ...ids,
      text: ["a"],
      name: "b",
      rating: "",
      role: "",
    });
  });

  it("refuses missing picks, bad ids and long values", () => {
    for (const wrong of [
      { ...ids, text: ["a"], rating: "c" },
      { ...ids, text: [], name: "b", rating: "c" },
      { ...ids, text: [""], name: "b", rating: "c" },
      { ...ids, formId: "x", text: ["a"], name: "b", rating: "c" },
      { ...ids, text: ["a".repeat(33)], name: "b", rating: "c" },
    ]) {
      expect(ResponsePicks.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });
});

import { describe, expect, it } from "vitest";
import { FormDefinition } from "./form.ts";
import type { Condition } from "./form-logic.ts";
import {
  calcPhrase,
  conditionLabel,
  conditionPhrase,
  exprText,
  groupLabel,
  groupPhrase,
  type Phrase,
} from "./form-logic-text.ts";

/** The phrase as plain text, one space between parts. */
const phraseText = (p: Phrase) => p.map((x) => x.text).join(" ");

const def = FormDefinition.parse({
  layout: "steps",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: false },
    { id: "email", type: "email", label: "Email", required: false },
    {
      id: "heard",
      type: "single_choice",
      label: "How did you hear about us?",
      required: false,
      options: [
        { id: "friend", label: "A friend told me" },
        { id: "search", label: "Search" },
        { id: "other", label: "Something else" },
      ],
    },
    { id: "nps", type: "nps", label: "How likely are you to recommend us?", required: false },
  ],
  variables: [{ id: "score", initial: 0 }],
});

const heard = (value: string[]): Condition => ({ left: { answer: "heard" }, op: "any_of", value });

describe("conditionPhrase", () => {
  it("leaves out the question's own answer and makes the picked values strong", () => {
    expect(conditionPhrase(def, heard(["friend"]), "heard")).toEqual([
      { text: "is" },
      { text: "A friend told me", strong: true },
    ]);
    expect(phraseText(conditionPhrase(def, heard(["friend", "search", "other"]), "heard"))).toBe(
      "is A friend told me, Search or Something else",
    );
  });

  it("names other questions by number and variables by name", () => {
    const email: Condition = { left: { answer: "email" }, op: "contains", value: "@acme.com" };
    expect(phraseText(conditionPhrase(def, email, "heard"))).toBe("2 contains @acme.com");
    const score: Condition = { left: { var: "score" }, op: "gte", value: 20 };
    expect(conditionPhrase(def, score, "nps")).toEqual([
      { text: "score", strong: true },
      { text: "is" },
      { text: "20", strong: true },
      { text: "or more" },
    ]);
    const answered: Condition = { left: { answer: "name" }, op: "answered" };
    expect(phraseText(conditionPhrase(def, answered, "name"))).toBe("is answered");
  });

  it("joins a group with and or or", () => {
    const g = {
      match: "all" as const,
      conditions: [
        heard(["other"]),
        { left: { answer: "email" }, op: "contains" as const, value: "@acme.com" },
      ],
    };
    expect(phraseText(groupPhrase(def, g, "heard"))).toBe(
      "is Something else and 2 contains @acme.com",
    );
  });
});

describe("map labels", () => {
  it("shows the value for the own answer and the name for anything else", () => {
    expect(conditionLabel(def, heard(["friend"]), "heard")).toBe("A friend told me");
    expect(conditionLabel(def, { left: { var: "score" }, op: "gte", value: 20 }, "nps")).toBe(
      "score ≥ 20",
    );
    expect(conditionLabel(def, { left: { answer: "nps" }, op: "gte", value: 9 }, "nps")).toBe(
      "≥ 9",
    );
    expect(conditionLabel(def, heard(["friend"]), "nps")).toBe("Q3 is A friend told me");
  });

  it("counts the conditions it does not show", () => {
    const g = {
      match: "any" as const,
      conditions: [heard(["other"]), { left: { answer: "name" }, op: "answered" as const }],
    };
    expect(groupLabel(def, g, "heard")).toBe("Something else +1");
  });
});

describe("calcPhrase", () => {
  it("reads each kind of calculation naturally", () => {
    const text = (op: "set" | "add" | "subtract" | "multiply" | "divide", value: number) =>
      phraseText(calcPhrase(def, { var: "score", op, value }, "nps"));
    expect(text("add", 10)).toBe("Add 10 to score");
    expect(text("subtract", 1)).toBe("Subtract 1 from score");
    expect(text("multiply", 2)).toBe("Multiply score by 2");
    expect(text("divide", 2)).toBe("Divide score by 2");
    expect(text("set", 0)).toBe("Set score to 0");
    expect(
      phraseText(calcPhrase(def, { var: "score", op: "add", value: { answer: "nps" } }, "nps")),
    ).toBe("Add answer to score");
  });

  it("writes formulas in words", () => {
    expect(exprText(def, { op: "add", args: [{ var: "score" }, 1] })).toBe("(score plus 1)");
    expect(exprText(def, { op: "round", args: [{ answer: "nps" }] })).toBe("answer 4 rounded");
    expect(exprText(def, { op: "max", args: [1, 2] })).toBe("(larger of 1 and 2)");
  });
});

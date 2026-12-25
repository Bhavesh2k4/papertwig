import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form.ts";
import type { Condition } from "./form-logic.ts";
import { conditionLabel, groupLabel } from "./form-logic-text.ts";

const def = {
  layout: "steps",
  questions: [
    { id: "a", type: "short_text", label: "Name", required: true },
    {
      id: "b",
      type: "multiple_choice",
      label: "Pages",
      required: true,
      options: [
        { id: "x", label: "Home" },
        { id: "y", label: "Shop" },
        { id: "z", label: "Blog" },
      ],
    },
  ],
} as FormDefinition;
const b = (op: Condition["op"], value?: Condition["value"]): Condition => ({
  left: { answer: "b" },
  op,
  ...(value === undefined ? {} : { value }),
});

describe("labels on the map", () => {
  it("does not name the question's own answer", () => {
    expect(conditionLabel(def, b("any_of", ["x"]), "b")).toBe("Home");
    expect(conditionLabel(def, b("any_of", ["x", "y", "z"]), "b")).toBe("Home, Shop or Blog");
    expect(conditionLabel(def, b("all_of", ["x", "y"]), "b")).toBe("Home and Shop");
    expect(conditionLabel(def, b("none_of", ["x"]), "b")).toBe("not Home");
    expect(conditionLabel(def, b("not_answered"), "b")).toBe("Left empty");
  });

  it("names anything else first", () => {
    expect(conditionLabel(def, b("any_of", ["y"]), "a")).toBe("Q2 Shop");
    expect(conditionLabel(def, b("answered"), "a")).toBe("Q2 answered");
    expect(conditionLabel(def, { left: { var: "score" }, op: "gte", value: 10 })).toBe(
      "score 10 or more",
    );
    expect(conditionLabel(def, { left: { hidden: "source" }, op: "equals", value: "ad" })).toBe(
      "source ad",
    );
  });

  it("joins conditions, and marks one that is not finished", () => {
    const conditions: Condition[] = [
      b("any_of", ["x"]),
      { left: { var: "score" }, op: "lt", value: 5 },
    ];
    expect(groupLabel(def, { match: "all", conditions }, "b")).toBe("Home and score under 5");
    expect(groupLabel(def, { match: "any", conditions }, "b")).toBe("Home or score under 5");
    expect(conditionLabel(def, b("any_of"), "b")).toBe("…");
    // A deleted question.
    expect(conditionLabel(def, { left: { answer: "z" }, op: "any_of", value: ["x"] }, "b")).toBe(
      "Q? …",
    );
  });

  it("reads dates as from and until", () => {
    const c: Condition = { left: { answer: "d" }, op: "gte", value: "2026-01-01" };
    expect(conditionLabel(def, c, "d")).toBe("from 2026-01-01");
  });
});

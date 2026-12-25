import type { FormDefinition } from "@papertwig/core";
import { linesOf, reach } from "@papertwig/core/form-reach";
import { describe, expect, it } from "vitest";
import { layoutMap } from "./logic-map-layout";

const text = (id: string) => ({ id, type: "short_text" as const, label: id, required: false });
const pick = (id: string, to: string) => ({
  id,
  type: "single_choice" as const,
  label: id,
  required: true,
  options: [
    { id: "yes", label: "Yes" },
    { id: "no", label: "No" },
  ],
  rules: [
    {
      when: {
        match: "all" as const,
        conditions: [{ left: { answer: id }, op: "any_of" as const, value: ["yes"] }],
      },
      jump: { question: to },
    },
  ],
});
const mapOf = (questions: FormDefinition["questions"]) => {
  const def = { layout: "steps", questions } as FormDefinition;
  const r = reach(def);
  return layoutMap(def, linesOf(def, r), r);
};

describe("layoutMap", () => {
  it("keeps questions everyone gets on the left and the others to the side", () => {
    const { spots } = mapOf([pick("a", "c"), text("b"), text("c")]);
    expect(spots.map((s) => [s.key, s.side])).toEqual([
      ["a", false],
      ["b", true],
      ["c", false],
      ["e:", false],
    ]);
  });

  it("puts cards one under the other, with a line for every way on", () => {
    const { spots, paths, height } = mapOf([pick("a", "c"), text("b"), text("c")]);
    spots.slice(1).forEach((s, i) => {
      const above = spots[i];
      expect(s.y).toBeGreaterThanOrEqual((above?.y ?? 0) + (above?.height ?? 0));
    });
    expect(height).toBeGreaterThan(spots.at(-1)?.y ?? 0);
    expect(paths.map((p) => `${p.line.from}>${p.line.to} ${p.line.label}`)).toEqual([
      "a>c Yes",
      "a>b Else",
      "b>c ",
      "c>e: ",
    ]);
  });
});

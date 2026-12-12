import { describe, expect, it } from "vitest";
import type { Rule } from "./form-logic.ts";
import {
  addAlwaysCalc,
  addCard,
  alwaysCalcs,
  canAddAlwaysCalc,
  duplicateRule,
  jumpNeverUsed,
  removeCalc,
  ruleSlots,
  setFallback,
  swapRules,
  updateCalc,
} from "./form-logic-view.ts";

const when = {
  match: "all" as const,
  conditions: [{ left: { answer: "a" }, op: "answered" as const }],
};
const card = (q: string): Rule => ({ when, jump: { question: q } });
const calc = (value: number) => ({ var: "score", op: "add" as const, value });

describe("ruleSlots", () => {
  it("sorts rules into cards, the fallback and calculations that always run", () => {
    const rules: Rule[] = [
      card("c"),
      { set: [calc(1)] },
      { jump: { ending: "bye" } },
      { when, set: [calc(2)] },
    ];
    expect(ruleSlots(rules)).toEqual({ cards: [0, 3], fallback: 2, onAnswer: [1] });
  });

  it("only the first unconditional jump is the fallback; a later one never jumps", () => {
    const rules: Rule[] = [{ jump: { question: "c" } }, { jump: { question: "d" } }];
    expect(ruleSlots(rules)).toEqual({ cards: [1], fallback: 0, onAnswer: [] });
    expect(jumpNeverUsed(rules, 1)).toBe(true);
    expect(jumpNeverUsed(rules, 0)).toBe(false);
  });

  it("a card after the fallback never jumps, even with conditions", () => {
    const rules: Rule[] = [
      card("b"),
      { jump: { ending: "bye" } },
      card("c"),
      { when, set: [calc(1)] },
    ];
    expect(jumpNeverUsed(rules, 0)).toBe(false);
    expect(jumpNeverUsed(rules, 2)).toBe(true);
    expect(jumpNeverUsed(rules, 3)).toBe(false);
  });
});

describe("rule edits", () => {
  it("a new card goes before the fallback, so it is checked first", () => {
    const rules: Rule[] = [{ set: [calc(1)] }, { jump: { ending: "bye" } }];
    expect(addCard(rules, card("c"))).toEqual([{ set: [calc(1)] }, card("c"), rules[1]]);
    expect(addCard([], card("c"))).toEqual([card("c")]);
  });

  it("sets, changes and clears where all other cases go", () => {
    const set = setFallback([card("c")], { ending: "bye" });
    expect(set).toEqual([card("c"), { jump: { ending: "bye" } }]);
    expect(setFallback(set, { question: "d" })).toEqual([card("c"), { jump: { question: "d" } }]);
    expect(setFallback(set, null)).toEqual([card("c")]);
    expect(setFallback([card("c")], null)).toEqual([card("c")]);
  });

  it("clearing a fallback that calculates keeps its calculations", () => {
    const rules: Rule[] = [{ set: [calc(1)], jump: { ending: "bye" } }];
    expect(setFallback(rules, null)).toEqual([{ set: [calc(1)] }]);
    expect(alwaysCalcs(rules)).toEqual([{ rule: 0, calc: 0 }]);
  });

  it("lists calculations that always run, in the order they run", () => {
    const rules: Rule[] = [
      { set: [calc(1), calc(2)] },
      card("c"),
      { set: [calc(3)], jump: { ending: "bye" } },
    ];
    expect(alwaysCalcs(rules)).toEqual([
      { rule: 0, calc: 0 },
      { rule: 0, calc: 1 },
      { rule: 2, calc: 0 },
    ]);
  });

  it("adds a calculation to the last calculations-only rule, or a new rule when full", () => {
    expect(addAlwaysCalc([card("c")], calc(1), 10)).toEqual([card("c"), { set: [calc(1)] }]);
    expect(addAlwaysCalc([{ set: [calc(1)] }], calc(2), 10)).toEqual([{ set: [calc(1), calc(2)] }]);
    expect(addAlwaysCalc([{ set: [calc(1)] }], calc(2), 1)).toEqual([
      { set: [calc(1)] },
      { set: [calc(2)] },
    ]);
    expect(canAddAlwaysCalc([{ set: [calc(1)] }], 1, 1)).toBe(false);
    expect(canAddAlwaysCalc([{ set: [calc(1)] }], 1, 2)).toBe(true);
    expect(canAddAlwaysCalc([card("c")], 2, 1)).toBe(true);
  });

  it("removing a calculation drops a rule left with nothing to do, and keeps the rest", () => {
    expect(removeCalc([{ set: [calc(1)] }], 0, 0)).toEqual([]);
    expect(removeCalc([{ set: [calc(1)], jump: { ending: "bye" } }], 0, 0)).toEqual([
      { jump: { ending: "bye" } },
    ]);
    expect(removeCalc([{ set: [calc(1), calc(2)] }], 0, 0)).toEqual([{ set: [calc(2)] }]);
    expect(updateCalc([{ set: [calc(1)] }], 0, 0, calc(5))).toEqual([{ set: [calc(5)] }]);
  });

  it("moves and duplicates cards without touching the others", () => {
    const rules = [card("c"), { set: [calc(1)] }, card("d")];
    expect(swapRules(rules, 0, 2)).toEqual([card("d"), { set: [calc(1)] }, card("c")]);
    const copy = duplicateRule(rules, 0);
    expect(copy).toEqual([card("c"), card("c"), { set: [calc(1)] }, card("d")]);
    expect(copy[1]).not.toBe(copy[0]);
  });
});

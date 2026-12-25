import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import { FormDefinition } from "./form.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { type Rule, walk } from "./form-logic.ts";
import { ANY, canGoTo, readLogic, tidy, writeLogic } from "./form-logic-view.ts";
import type { Question } from "./form-questions.ts";

const options = ["a", "b", "c"].map((id) => ({ id, label: id.toUpperCase() }));
const one = { id: "q", type: "single_choice", label: "Q", required: true, options } as Question;
const many = { ...one, type: "multiple_choice" } as Question;
const text = { id: "q", type: "short_text", label: "Q", required: false } as Question;
const pick = (...value: string[]): Rule["when"] => ({
  match: "all",
  conditions: [{ left: { answer: "q" }, op: "any_of", value }],
});
const add = (n: number, v = "score") => ({ var: v, op: "add" as const, value: n });

describe("one question's rules, as the Logic tab shows them", () => {
  it("keeps what every generated form does", () => {
    // A rule that both adds and jumps is written as two, sums first. That only matters when a
    // jump checks a variable the same question changes, so those are left out here.
    const plain = logicForm.filter((def) =>
      def.questions.every((q) =>
        (q.rules ?? []).every((r) => !r.jump || !r.when?.conditions.some((c) => "var" in c.left)),
      ),
    );
    fc.assert(
      fc.property(
        plain.chain((def) => fc.tuple(fc.constant(def), answersFor(def), hiddenValues)),
        ([def, answers, hidden]) => {
          const next = { ...def, questions: def.questions.map(tidy) };
          expect(walk(next, answers, hidden)).toEqual(walk(def, answers, hidden));
          expect(next.questions.map(tidy)).toEqual(next.questions);
          expect(FormDefinition.safeParse(next).error).toBeUndefined();
        },
      ),
    );
  });

  it("reads points per answer, and gives answers with the same points one rule", () => {
    const q = writeLogic(one, {
      points: { a: { score: 5 }, b: { score: 5 }, c: { score: 0 } },
      sums: [],
      gos: [],
    });
    expect(q.rules).toEqual([{ when: pick("a", "b"), set: [add(5)] }]);
    expect(readLogic(q).points).toEqual({ a: { score: 5 }, b: { score: 5 } });
  });

  it("picking two answers adds both, so there each has its own rule", () => {
    const points = { a: { score: 5 }, b: { score: 5 } };
    const q = writeLogic(many, { points, sums: [], gos: [] });
    expect(q.rules).toHaveLength(2);
    expect(readLogic(q).points).toEqual(points);
    // "A or B: 5" adds once, which points cannot say: it stays a calculation.
    const either = { when: pick("a", "b"), set: [add(5)] };
    expect(readLogic({ ...many, rules: [either] } as Question)).toMatchObject({
      points: {},
      sums: [either],
    });
  });

  it("gives points for any answer to a question without options", () => {
    const q = writeLogic(text, { points: { [ANY]: { score: 2 } }, sums: [], gos: [] });
    expect(q.rules?.[0]?.when?.conditions).toEqual([{ left: { answer: "q" }, op: "answered" }]);
    expect(readLogic(q).points).toEqual({ [ANY]: { score: 2 } });
  });

  it("keeps every other rule: several conditions, sums, and points after a sum", () => {
    const rules: Rule[] = [
      { when: pick("a"), set: [add(1)] },
      { set: [{ var: "total", op: "multiply", value: 2 }] },
      { when: pick("b"), set: [add(1, "total")] },
      {
        when: {
          match: "any",
          conditions: [
            { left: { answer: "q" }, op: "any_of", value: ["a"] },
            { left: { hidden: "ref" }, op: "equals", value: "ad" },
          ],
        },
        jump: { ending: "e" },
      },
      { jump: { question: "z" } },
    ];
    const q = { ...one, rules } as Question;
    const l = readLogic(q);
    expect(l.sums).toHaveLength(2);
    expect(l.other).toEqual({ question: "z" });
    expect(tidy(q)).toEqual(q);
  });

  it("keeps a rule that is not finished, and drops one that can never decide", () => {
    const half: Rule = { when: pick("a") };
    expect(tidy({ ...one, rules: [half] } as Question).rules).toEqual([half]);
    const late = { when: pick("b"), jump: { ending: "e" } };
    const always = { jump: { ending: "f" } };
    expect(tidy({ ...one, rules: [always, late] } as Question).rules).toEqual([always]);
  });

  it("only goes to later questions, and with Pages to the first of a page", () => {
    const questions = ["1", "1", "2", "2"].map((s, i) => ({ ...text, id: `q${i}`, section: s }));
    const def = (layout: string) => ({ layout, questions }) as FormDefinition;
    const to = (layout: string) => [0, 1, 2, 3].filter((n) => canGoTo(def(layout), 0, n));
    expect(to("steps")).toEqual([1, 2, 3]);
    expect(to("sections")).toEqual([2]);
  });
});

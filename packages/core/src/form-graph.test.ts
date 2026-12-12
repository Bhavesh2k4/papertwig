import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import { FormDefinition } from "./form.ts";
import { moveQuestion } from "./form-edit.ts";
import { conditionText, logicGraph } from "./form-graph.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { walk } from "./form-logic.ts";

const yesNo = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
];
const no = {
  match: "all" as const,
  conditions: [{ left: { answer: "a" }, op: "any_of" as const, value: ["no"] }],
};

function form(rules: unknown[], extra: object = {}) {
  return FormDefinition.parse({
    layout: "steps",
    questions: [
      { id: "a", type: "single_choice", label: "Coming?", required: true, options: yesNo, rules },
      { id: "b", type: "short_text", label: "Who with?", required: false },
      { id: "c", type: "email", label: "Email", required: true },
    ],
    ...extra,
  });
}

const edges = (def: FormDefinition) =>
  logicGraph(def).edges.map(
    (e) => `${e.from}>${e.to}${e.label ? ` [${e.label}]` : ""}${e.ignored ? " ignored" : ""}`,
  );

describe("logicGraph", () => {
  it("chains questions to Submit when there is no logic", () => {
    const g = logicGraph(form([]));
    expect(g.nodes.map((n) => n.id)).toEqual(["q:a", "q:b", "q:c", "end"]);
    expect(edges(form([]))).toEqual(["q:a>q:b", "q:b>q:c", "q:c>end"]);
  });

  it("draws a conditional jump beside the next step, in words", () => {
    expect(edges(form([{ when: no, jump: { question: "c" } }]))).toEqual([
      "q:a>q:c [if “Coming?” is any of No]",
      "q:a>q:b",
      "q:b>q:c",
      "q:c>end",
    ]);
  });

  it("a jump with no condition replaces the next step and hides later jumps", () => {
    const def = form([{ jump: { ending: "bye" } }, { when: no, jump: { question: "c" } }], {
      endings: [
        { id: "thanks", title: "Thanks" },
        { id: "bye", title: "Bye" },
      ],
    });
    expect(edges(def)).toEqual(["q:a>e:bye [always]", "q:b>q:c", "q:c>e:thanks"]);
  });

  it("a question that may be skipped keeps its next step beside an unconditional jump", () => {
    const def = FormDefinition.parse({
      ...form([]),
      questions: form([]).questions.map((q) =>
        q.id === "b"
          ? {
              ...q,
              showIf: { match: "all", conditions: [{ left: { answer: "a" }, op: "answered" }] },
              rules: [{ jump: { ending: "x" } }],
            }
          : q,
      ),
      endings: [{ id: "x", title: "X" }],
    });
    expect(edges(def)).toContain("q:b>q:c [when not shown]");
    expect(logicGraph(def).nodes.find((n) => n.id === "q:b")).toMatchObject({ conditional: true });
  });

  it("a jump knows which of its question's rules it comes from", () => {
    const yes = { match: "all" as const, conditions: [{ ...no.conditions[0], value: ["yes"] }] };
    const def = form([
      { when: yes, jump: { question: "b" } },
      { when: no, jump: { question: "c" } },
    ]);
    const jumps = (d: typeof def) => logicGraph(d).edges.filter((e) => e.kind === "jump");
    expect(jumps(def).map((e) => e.rule)).toEqual([0, 1]);
    expect(jumps(moveQuestion(def, 2, 0)).find((e) => e.ignored)).toMatchObject({ rule: 1 });
  });

  it("shows a backward jump (after a move) as ignored", () => {
    const moved = moveQuestion(form([{ when: no, jump: { question: "c" } }]), 2, 0);
    expect(edges(moved)).toContain("q:a>q:c [if “Coming?” is any of No] ignored");
    expect(edges(moved)).toContain("q:a>q:b");
  });

  it("describes conditions with labels, values and variables", () => {
    const def = form([]);
    expect(conditionText(def, { left: { answer: "a" }, op: "none_of", value: ["yes", "no"] })).toBe(
      "“Coming?” is none of Yes, No",
    );
    expect(conditionText(def, { left: { var: "score" }, op: "gte", value: 3 })).toBe("score ≥ 3");
    expect(conditionText(def, { left: { hidden: "ref" }, op: "answered" })).toBe("ref is answered");
  });

  it("on random valid forms: edges join known nodes, go forward, and the walk follows them", () => {
    fc.assert(
      fc.property(
        logicForm.chain((def) => fc.tuple(fc.constant(def), answersFor(def), hiddenValues)),
        ([def, answers, hidden]) => {
          const g = logicGraph(def);
          const order = new Map(g.nodes.map((n, i) => [n.id, i]));
          for (const e of g.edges) {
            expect(order.has(e.from) && order.has(e.to)).toBe(true);
            expect(e.ignored).toBeUndefined();
            expect(order.get(e.to) ?? -1).toBeGreaterThan(order.get(e.from) ?? 0);
          }
          for (const n of g.nodes) {
            if (n.kind === "question") expect(g.edges.some((e) => e.from === n.id)).toBe(true);
          }
          // Every step of a real walk, and its ending, can be reached in the graph.
          const reach = (from: string, to: string) => {
            const seen = new Set([from]);
            const todo = [from];
            while (todo.length) {
              const x = todo.pop() as string;
              if (x === to) return true;
              for (const e of g.edges) {
                if (e.from === x && !seen.has(e.to)) {
                  seen.add(e.to);
                  todo.push(e.to);
                }
              }
            }
            return false;
          };
          const result = walk(def, answers, hidden);
          const steps = result.path.map((id) => `q:${id}`);
          const end = result.ending ? `e:${result.ending}` : "end";
          [...steps, end].reduce((a, b) => {
            expect(reach(a, b)).toBe(true);
            return b;
          });
        },
      ),
      { numRuns: 300 },
    );
  });
});

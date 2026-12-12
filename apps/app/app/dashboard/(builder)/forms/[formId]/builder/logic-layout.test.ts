import { FormDefinition } from "@papertwig/core";
import { logicGraph } from "@papertwig/core/form-graph";
import { describe, expect, it } from "vitest";
import { layoutMap, NODE } from "./logic-layout";

const when = (q: string) => ({
  match: "all" as const,
  conditions: [{ left: { answer: q }, op: "answered" as const }],
});

function form(rules: Record<string, unknown[]>) {
  const ids = ["a", "b", "c", "d", "e"];
  return FormDefinition.parse({
    layout: "steps",
    questions: ids.map((id) => ({
      id,
      type: "short_text",
      label: `Question ${id}`,
      required: false,
      ...(rules[id] ? { rules: rules[id] } : {}),
    })),
    endings: [
      { id: "thanks", title: "Thanks" },
      { id: "launch", title: "See you at launch" },
    ],
  });
}

/** The first number in a path ("M358,80 …"): where it starts. */
const start = (d: string) => d.slice(1).split(/[ ,]/).map(Number);

describe("layoutMap", () => {
  it("stacks questions, puts endings in a row under them and keeps everything in view", () => {
    const g = logicGraph(form({}));
    const map = layoutMap(g, () => "");
    const q = map.nodes.slice(0, 5);
    expect(q.map((n) => n.y - (q[0]?.y ?? 0))).toEqual([0, 82, 164, 246, 328]);
    expect(new Set(q.map((n) => n.x)).size).toBe(1);
    const [thanks, launch] = map.nodes.slice(5);
    expect(thanks?.y).toBe(launch?.y);
    expect((launch?.x ?? 0) - (thanks?.x ?? 0)).toBe(240);
    for (const n of map.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(0);
      expect(n.x + n.w).toBeLessThanOrEqual(map.width);
      expect(n.y + n.h).toBeLessThanOrEqual(map.height);
    }
    // The next steps run straight down the middle of the column.
    const middle = (q[0]?.x ?? 0) + NODE.w / 2;
    expect(map.paths.filter((p) => p.d.includes(" L")).map((p) => start(p.d)[0])).toEqual([
      middle,
      middle,
      middle,
      middle,
    ]);
  });

  it("draws forward jumps on the right, backward ones on the left, apart when they overlap", () => {
    const def = form({
      b: [{ when: when("b"), jump: { question: "d" } }],
      c: [{ when: when("c"), jump: { question: "e" } }],
    });
    // Move e to the top: c's jump now goes backwards.
    const moved = { ...def, questions: [def.questions[4], ...def.questions.slice(0, 4)] };
    const map = layoutMap(logicGraph(moved as FormDefinition), (e) =>
      e.kind === "jump" ? "label" : "",
    );
    const left = map.nodes[0]?.x ?? 0;
    const back = map.paths.find((p) => p.tone === "back");
    const jump = map.paths.find((p) => p.tone === "jump");
    expect(start(back?.d ?? "")[0]).toBe(left);
    expect(start(jump?.d ?? "")[0]).toBe(left + NODE.w);
    expect(back?.label?.x).toBeLessThan(left);
    expect(jump?.label?.x).toBeGreaterThan(left + NODE.w);

    const both = layoutMap(logicGraph(def), (e) => (e.kind === "jump" ? "label" : ""));
    const xs = both.paths.filter((p) => p.tone === "jump").map((p) => p.label?.x);
    expect(new Set(xs).size).toBe(2);
  });

  it("keeps a long label clear of the cards, and the outer jump further out", () => {
    const def = form({
      b: [{ when: when("b"), jump: { question: "d" } }],
      c: [{ when: when("c"), jump: { question: "e" } }],
    });
    const long = "A much longer label here";
    const map = layoutMap(logicGraph(def), (e) =>
      e.kind !== "jump" ? "" : e.from === "q:b" ? long : "9",
    );
    const right = (map.nodes[0]?.x ?? 0) + NODE.w;
    const [inner, outer] = map.paths
      .filter((p) => p.tone === "jump")
      .sort((a, b) => (a.label?.x ?? 0) - (b.label?.x ?? 0));
    for (const p of [inner, outer]) {
      const l = p?.label;
      expect((l?.x ?? 0) - (l?.w ?? 0) / 2).toBeGreaterThan(right);
    }
    expect(outer?.label?.x).toBeGreaterThan(inner?.label?.x ?? 0);
  });

  it("labels a straight next step beside it", () => {
    const def = form({ b: [{ when: when("b"), jump: { question: "d" } }] });
    const map = layoutMap(logicGraph(def), (e) => (e.kind === "next" ? "next" : ""));
    const step = map.paths.find((p) => p.tone === "next" && p.d.includes(" L"));
    const [x] = start(step?.d ?? "");
    expect(step?.label?.x).toBeGreaterThan(x ?? 0);
  });
});

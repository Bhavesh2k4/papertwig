// The logic as a graph, for the builder's read-only flowchart (Phase 3 slice 4). No Zod
// import. It follows walk()'s rules: questions in order, a shown question's first matching
// jump wins, a jump that does not go forward is ignored, and the form ends at the first
// ending when nothing chose another.

import type { FormDefinition } from "./form.ts";
import type { Condition, ConditionGroup, Rule } from "./form-logic.ts";

export type GraphNode =
  | { id: string; kind: "question"; ref: string; label: string; conditional: boolean }
  | { id: string; kind: "ending"; ref: string; label: string }
  | { id: string; kind: "end"; label: string };

export type GraphEdge = {
  id: string;
  from: string;
  to: string;
  kind: "next" | "jump";
  /** Plain text, such as "if q1 is any of Yes". Empty for the plain next step. */
  label: string;
  /** A jump that does not go forward; walk() ignores it and the builder flags it. */
  ignored?: boolean;
};

export type LogicGraph = { nodes: GraphNode[]; edges: GraphEdge[] };

const OP_TEXT: Record<Condition["op"], string> = {
  answered: "is answered",
  not_answered: "is not answered",
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "does not contain",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  any_of: "is any of",
  all_of: "has all of",
  none_of: "is none of",
};

/** A condition in words, using question labels and option labels. Plain text. */
export function conditionText(def: FormDefinition, c: Condition): string {
  let name: string;
  let options = new Map<string, string>();
  if ("answer" in c.left) {
    const id = c.left.answer;
    const q = def.questions.find((x) => x.id === id);
    name = q ? `“${short(q.label)}”` : id;
    if (q && "options" in q) options = new Map(q.options.map((o) => [o.id, o.label]));
  } else name = "hidden" in c.left ? c.left.hidden : c.left.var;
  const v = c.value;
  const value = Array.isArray(v)
    ? v.map((id) => options.get(id) ?? id).join(", ")
    : v === undefined
      ? ""
      : String(v);
  return [name, OP_TEXT[c.op], value].filter(Boolean).join(" ");
}

export function groupText(def: FormDefinition, g: ConditionGroup): string {
  return g.conditions.map((c) => conditionText(def, c)).join(g.match === "all" ? " and " : " or ");
}

function short(s: string): string {
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
}

/** "Jump 2" (numbered in graph order), "Jump 2, ignored", or "Next" for a next step. */
export function jumpName(graph: LogicGraph, edgeId: string): string {
  const edge = graph.edges.find((e) => e.id === edgeId);
  if (!edge || edge.kind === "next") return "Next";
  const n = graph.edges.filter((e) => e.kind === "jump").findIndex((e) => e.id === edgeId) + 1;
  return edge.ignored ? `Jump ${n}, ignored` : `Jump ${n}`;
}

export function logicGraph(def: FormDefinition): LogicGraph {
  const endings = def.endings ?? [];
  const nodes: GraphNode[] = def.questions.map((q) => ({
    id: `q:${q.id}`,
    kind: "question",
    ref: q.id,
    label: q.label,
    conditional: q.showIf !== undefined,
  }));
  if (endings.length === 0) nodes.push({ id: "end", kind: "end", label: "Submit" });
  for (const e of endings)
    nodes.push({ id: `e:${e.id}`, kind: "ending", ref: e.id, label: e.title });

  const finish = endings[0] ? `e:${endings[0].id}` : "end";
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const edges: GraphEdge[] = [];
  def.questions.forEach((q, i) => {
    const from = `q:${q.id}`;
    // walk(): the first matching rule with a jump decides, even one it then ignores, so a
    // jump with no condition hides later jumps; if it goes forward, the next step too.
    let blocked = false;
    let always = false;
    (q.rules ?? []).forEach((rule: Rule, r) => {
      const jump = rule.jump;
      if (!jump || blocked) return;
      if (!rule.when) blocked = true;
      const label = rule.when ? `if ${groupText(def, rule.when)}` : "always";
      const id = `${from}:r${r}`;
      if ("ending" in jump) {
        if (!endings.some((e) => e.id === jump.ending)) return;
        edges.push({ id, from, to: `e:${jump.ending}`, kind: "jump", label });
        if (!rule.when) always = true;
        return;
      }
      const to = index.get(jump.question);
      if (to === undefined) return;
      const forward = to > i;
      const target = `q:${jump.question}`;
      edges.push({
        id,
        from,
        to: target,
        kind: "jump",
        label,
        ...(forward ? {} : { ignored: true }),
      });
      if (forward && !rule.when) always = true;
    });
    // An unconditional jump means the next step is taken only when the question is not
    // shown, because a skipped question's rules do not run.
    if (always && !q.showIf) return;
    const next = def.questions[i + 1];
    edges.push({
      id: `${from}:next`,
      from,
      to: next ? `q:${next.id}` : finish,
      kind: "next",
      label: always ? "when not shown" : "",
    });
  });
  return { nodes, edges };
}

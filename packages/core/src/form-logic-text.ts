// Logic in words, for the Logic tab's List view and the labels on its map (logic UI
// refresh, 2026-12-12). No Zod import. A phrase is a list of words and values; the values
// the owner picked are "strong" and shown in bold. A question's own answer is not named:
// "is A friend told me" under question 3 means question 3's answer.

import type { FormDefinition } from "./form.ts";
import type { Calc, Condition, ConditionGroup, ConditionOp, Expr } from "./form-logic.ts";

export type Part = { text: string; strong?: boolean };
export type Phrase = Part[];

const WORDS: Record<ConditionOp, string> = {
  answered: "is answered",
  not_answered: "is not answered",
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "does not contain",
  gt: "is more than",
  gte: "is",
  lt: "is less than",
  lte: "is",
  any_of: "is",
  all_of: "has all of",
  none_of: "is not",
};

const SHORT: Record<ConditionOp, string> = {
  answered: "answered",
  not_answered: "not answered",
  equals: "=",
  not_equals: "≠",
  contains: "contains",
  not_contains: "does not contain",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  any_of: "is",
  all_of: "has",
  none_of: "is not",
};

/** "A", "A or B", "A, B or C" (with "and" for all_of). */
function list(items: string[], last: string): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`;
}

/** The value a condition checks against, in words: option labels for choices. */
function valueText(def: FormDefinition, c: Condition): string {
  const v = c.value;
  if (v === undefined) return "…";
  if (!Array.isArray(v)) return String(v);
  const left = c.left;
  const q = "answer" in left ? def.questions.find((x) => x.id === left.answer) : undefined;
  const names = new Map(q && "options" in q ? q.options.map((o) => [o.id, o.label]) : []);
  const labels = v.map((id) => names.get(id) ?? id);
  if (labels.length === 0) return "…";
  return list(labels, c.op === "all_of" ? "and" : "or");
}

/** What a condition looks at: nothing for the question's own answer, else its name. */
function subject(def: FormDefinition, c: Condition, self: string | undefined): Part | null {
  const left = c.left;
  if ("answer" in left) {
    if (left.answer === self) return null;
    const i = def.questions.findIndex((q) => q.id === left.answer);
    return { text: i >= 0 ? String(i + 1) : left.answer };
  }
  return { text: "hidden" in left ? left.hidden : left.var, strong: true };
}

/** "is A friend told me", "2 contains @acme.com", "score is 20 or more". */
export function conditionPhrase(def: FormDefinition, c: Condition, self?: string): Phrase {
  const who = subject(def, c, self);
  const out: Phrase = who ? [who, { text: WORDS[c.op] }] : [{ text: WORDS[c.op] }];
  if (c.op === "answered" || c.op === "not_answered") return out;
  out.push({ text: valueText(def, c), strong: true });
  if (c.op === "gte") out.push({ text: "or more" });
  if (c.op === "lte") out.push({ text: "or less" });
  return out;
}

/** The conditions of a group, joined by "and" or "or". */
export function groupPhrase(def: FormDefinition, g: ConditionGroup, self?: string): Phrase {
  return g.conditions.flatMap((c, k) => [
    ...(k > 0 ? [{ text: g.match === "all" ? "and" : "or" }] : []),
    ...conditionPhrase(def, c, self),
  ]);
}

/** A short label for the map: the value for the own answer ("No"), else "score ≥ 20". */
export function conditionLabel(def: FormDefinition, c: Condition, self?: string): string {
  const who = subject(def, c, self);
  const value = c.op === "answered" || c.op === "not_answered" ? "" : valueText(def, c);
  if (!who && c.op === "any_of") return value;
  const name = who ? ("answer" in c.left ? `Q${who.text}` : who.text) : "";
  return [name, SHORT[c.op], value].filter(Boolean).join(" ");
}

/** The map label of a rule's conditions: the first one, and how many more there are. */
export function groupLabel(def: FormDefinition, g: ConditionGroup, self?: string): string {
  const [first, ...rest] = g.conditions;
  if (!first) return "";
  const label = conditionLabel(def, first, self);
  return rest.length ? `${label} +${rest.length}` : label;
}

const EXPR_OPS = {
  add: "plus",
  subtract: "minus",
  multiply: "times",
  divide: "divided by",
  min: "smaller of",
  max: "larger of",
} as const;

/** A calculation's value in words: "10", "answer", "answer 2", "score", "(score plus 1)". */
export function exprText(def: FormDefinition, e: Expr, self?: string): string {
  if (typeof e === "number") return String(e);
  if ("answer" in e) {
    if (e.answer === self) return "answer";
    const i = def.questions.findIndex((q) => q.id === e.answer);
    return `answer ${i >= 0 ? i + 1 : e.answer}`;
  }
  if ("var" in e) return e.var;
  if (e.op === "round") return `${exprText(def, e.args[0], self)} rounded`;
  const [a, b] = e.args;
  if (e.op === "min" || e.op === "max")
    return `(${EXPR_OPS[e.op]} ${exprText(def, a, self)} and ${exprText(def, b, self)})`;
  return `(${exprText(def, a, self)} ${EXPR_OPS[e.op]} ${exprText(def, b, self)})`;
}

/** "Add 10 to score", "Subtract answer from score", "Set score to 0". */
export function calcPhrase(def: FormDefinition, c: Calc, self?: string): Phrase {
  const value = { text: exprText(def, c.value, self) };
  const v = { text: c.var, strong: true };
  switch (c.op) {
    case "add":
      return [{ text: "Add" }, value, { text: "to" }, v];
    case "subtract":
      return [{ text: "Subtract" }, value, { text: "from" }, v];
    case "multiply":
      return [{ text: "Multiply" }, v, { text: "by" }, value];
    case "divide":
      return [{ text: "Divide" }, v, { text: "by" }, value];
    case "set":
      return [{ text: "Set" }, v, { text: "to" }, value];
  }
}

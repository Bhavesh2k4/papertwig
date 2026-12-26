// A rule's conditions in a few words, for the lines on the Logic tab's map. No Zod import.
// The question's own answer is not named: "A friend", "4 or more". Anything else is named
// first: "Q2 Shop", "score 10 or more".

import type { FormDefinition } from "./form.ts";
import { choicesOf } from "./form-format.ts";
import type { Condition, ConditionGroup, ConditionOp } from "./form-logic.ts";

const BEFORE: Partial<Record<ConditionOp, string>> = {
  answered: "Answered",
  not_answered: "Left empty",
  not_equals: "not",
  none_of: "not",
  contains: "contains",
  not_contains: "without",
  gt: "over",
  lt: "under",
};
const AFTER: Partial<Record<ConditionOp, string>> = { gte: "or more", lte: "or less" };

function list(items: string[], last: string): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} ${last} ${items.at(-1)}`;
}

function valueText(def: FormDefinition, c: Condition): string {
  if (!Array.isArray(c.value)) return c.value === undefined ? "…" : String(c.value);
  const left = c.left;
  const q = "answer" in left ? def.questions.find((x) => x.id === left.answer) : undefined;
  if (!q) return "…"; // deleted
  const names = new Map(choicesOf(q).map((o) => [o.id, o.label]));
  return list(
    c.value.map((id) => names.get(id) || "Untitled"),
    c.op === "all_of" ? "and" : "or",
  );
}

export function conditionLabel(def: FormDefinition, c: Condition, self?: string): string {
  const left = c.left;
  let who = "";
  if ("var" in left) who = left.var;
  else if ("hidden" in left) who = left.hidden;
  else if (left.answer !== self)
    who = `Q${def.questions.findIndex((q) => q.id === left.answer) + 1 || "?"}`;
  const bare = c.op === "answered" || c.op === "not_answered";
  // Dates read better the other way round: "from 2026-01-01".
  const day = typeof c.value === "string" && (c.op === "gte" || c.op === "lte");
  const words = day
    ? [c.op === "gte" ? "from" : "until", valueText(def, c)]
    : [BEFORE[c.op], bare ? "" : valueText(def, c), AFTER[c.op]];
  const text = words.filter(Boolean).join(" ");
  return who ? `${who} ${bare ? text.toLowerCase() : text}` : text;
}

export function groupLabel(def: FormDefinition, g: ConditionGroup, self?: string): string {
  return g.conditions
    .map((c) => conditionLabel(def, c, self))
    .join(g.match === "all" ? " and " : " or ");
}

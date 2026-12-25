// How the Logic tab reads and writes one question's rules (Phase 10, 2026-12-25). No Zod
// import. A question's rules are one list, read top to bottom by walk(): every match's
// calculations apply, and the first match with a jump decides. The tab shows it as:
// - points: numbers added per answer ("Shop: 5"), or for any answer;
// - sums: every other calculation, with its conditions;
// - gos: "If … go to …, else if … go to …", in order;
// - other: "Else go to …"; none means the next question.
// Written back in that order, so a rule that checks a score counts this answer too.

import type { FormDefinition } from "./form.ts";
import { choicesOf } from "./form-format.ts";
import type { Calc, Condition, Rule, Target } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";

/** Numbers added, by answer (an option's id, or ANY), then by variable. */
export type Points = Record<string, Record<string, number>>;
export type Logic = { points: Points; sums: Rule[]; gos: Rule[]; other?: Target | undefined };

/** Points for any answer, on questions without a list of answers. */
export const ANY = "*";

/** The answers a rule can tell apart. Ranking puts all of them in an order, so it has none. */
export const optionsOf = (q: Question): { id: string; label: string }[] =>
  q.type === "ranking" ? [] : choicesOf(q);

export const picksMany = (q: Question): boolean =>
  q.type === "multiple_choice" || (q.type === "picture_choice" && q.multiple === true);

/** The answers a rule gives points for, or null when it is not a plain "add" per answer. */
function pointsFor(q: Question, r: Rule): string[] | null {
  const [c, more] = r.when?.conditions ?? [];
  if (!c || more || !("answer" in c.left) || c.left.answer !== q.id) return null;
  if (!r.set?.every((s) => s.op === "add" && typeof s.value === "number")) return null;
  const options = optionsOf(q);
  if (!options.length) return c.op === "answered" ? [ANY] : null;
  if (c.op !== "any_of" || !Array.isArray(c.value) || !c.value.length) return null;
  // "A or B gives 5" is 5 for picking both; as points per answer it would be 10.
  if (picksMany(q) && c.value.length > 1) return null;
  return c.value.every((id) => options.some((o) => o.id === id)) ? c.value : null;
}

export function readLogic(q: Question): Logic {
  const out: Logic = { points: {}, sums: [], gos: [] };
  for (const { when, set, jump } of q.rules ?? []) {
    if (set?.length) {
      const rule: Rule = when ? { when, set } : { set };
      // Only points that come first: a later one may follow a "multiply".
      const ids = out.sums.length ? null : pointsFor(q, rule);
      if (ids) for (const id of ids) addPoints(out.points, id, set);
      else out.sums.push(rule);
    }
    // Nothing after an "always go to" can decide.
    if (out.other) continue;
    if (!when) out.other = jump;
    else if (jump) out.gos.push({ when, jump });
    else if (!set?.length) out.gos.push({ when });
  }
  return out;
}

function addPoints(points: Points, id: string, set: Calc[]) {
  const of = { ...points[id] };
  for (const s of set) if (typeof s.value === "number") of[s.var] = (of[s.var] ?? 0) + s.value;
  points[id] = of;
}

export function writeLogic(q: Question, l: Logic): Question {
  const rules: Rule[] = [
    ...pointRules(q, l.points),
    ...l.sums,
    ...l.gos,
    ...(l.other ? [{ jump: l.other }] : []),
  ];
  const { rules: _old, ...rest } = q;
  return (rules.length ? { ...rest, rules } : rest) as Question;
}

function pointRules(q: Question, points: Points): Rule[] {
  const left = { answer: q.id };
  const options = optionsOf(q);
  // Answers with the same points share a rule, unless picking two of them should add twice.
  const groups = new Map<string, { ids: string[]; set: Calc[] }>();
  for (const id of options.length ? options.map((o) => o.id) : [ANY]) {
    const set = Object.entries(points[id] ?? {})
      .filter(([, n]) => n !== 0)
      .map(([v, value]): Calc => ({ var: v, op: "add", value }));
    if (!set.length) continue;
    const key = picksMany(q) ? id : JSON.stringify(set);
    const at = groups.get(key);
    if (at) at.ids.push(id);
    else groups.set(key, { ids: [id], set });
  }
  return [...groups.values()].map(({ ids, set }) => {
    const c: Condition = options.length
      ? { left, op: "any_of", value: ids }
      : { left, op: "answered" };
    return { when: { match: "all", conditions: [c] }, set };
  });
}

/** The question with its rules in the order the Logic tab writes them. */
export const tidy = (q: Question): Question => (q.rules ? writeLogic(q, readLogic(q)) : q);

/** Whether a rule on question `i` may go to `to`: later and, with Pages, starting a page. */
export function canGoTo(def: FormDefinition, i: number, to: number): boolean {
  if (to <= i || to >= def.questions.length) return false;
  return def.layout !== "sections" || def.questions[to - 1]?.section !== def.questions[to]?.section;
}

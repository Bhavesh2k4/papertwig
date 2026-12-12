// How the Logic tab shows and edits one question's rules (logic UI refresh, 2026-12-12).
// No Zod import. walk() applies every matching rule's calculations in order and takes the
// first matching jump, so the panel shows a question's rules in three places:
// - rule cards: rules with conditions ("Go to … when …", their calculations under "Also");
// - "All other cases go to": the first rule with a jump and no conditions (the fallback);
// - "On answer": calculations that always run, from rules with no conditions.
// The helpers keep the order walk() relies on, so the panel never changes what a rule does:
// a new card goes before the fallback, where it can still match.

import type { Calc, Rule, Target } from "./form-logic.ts";

export type RuleSlots = {
  /** Rules shown as cards, by index, in order. */
  cards: number[];
  /** The rule behind "All other cases go to", if there is one. */
  fallback: number | null;
  /** Rules that only calculate: no conditions and no jump. */
  onAnswer: number[];
};

export function ruleSlots(rules: readonly Rule[]): RuleSlots {
  const cards: number[] = [];
  const onAnswer: number[] = [];
  let fallback: number | null = null;
  rules.forEach((rule, i) => {
    if (!rule.when && !rule.jump) onAnswer.push(i);
    else if (!rule.when && fallback === null) fallback = i;
    else cards.push(i);
  });
  return { cards, fallback, onAnswer };
}

/**
 * A card whose jump never happens: the fallback comes before it and always matches, so
 * walk() takes the fallback's jump first. Its calculations still run when it matches.
 */
export function jumpNeverUsed(rules: readonly Rule[], i: number): boolean {
  const { fallback } = ruleSlots(rules);
  return fallback !== null && i > fallback && rules[i]?.jump !== undefined;
}

/** Where each "On answer" calculation is: its rule and its place in that rule. */
export function alwaysCalcs(rules: readonly Rule[]): { rule: number; calc: number }[] {
  const { fallback, onAnswer } = ruleSlots(rules);
  const at = fallback === null ? onAnswer : [...onAnswer, fallback].sort((a, b) => a - b);
  return at.flatMap((r) => (rules[r]?.set ?? []).map((_, calc) => ({ rule: r, calc })));
}

/** Adds a card before the fallback (or at the end), so it is checked before it. */
export function addCard(rules: readonly Rule[], rule: Rule): Rule[] {
  const { fallback } = ruleSlots(rules);
  if (fallback === null) return [...rules, rule];
  return [...rules.slice(0, fallback), rule, ...rules.slice(fallback)];
}

/** Sets where "all other cases" go; null means on to the next question. */
export function setFallback(rules: readonly Rule[], target: Target | null): Rule[] {
  const { fallback } = ruleSlots(rules);
  if (fallback === null) return target ? [...rules, { jump: target }] : [...rules];
  if (target) return rules.map((r, i) => (i === fallback ? { ...r, jump: target } : r));
  const set = rules[fallback]?.set ?? [];
  // Its calculations still run on every answer, so they stay as an "On answer" rule.
  if (set.length) return rules.map((r, i) => (i === fallback ? { set } : r));
  return rules.filter((_, i) => i !== fallback);
}

/** Whether an "On answer" calculation can be added within the limits. */
export function canAddAlwaysCalc(rules: readonly Rule[], maxRules: number, maxCalcs: number) {
  const last = ruleSlots(rules).onAnswer.at(-1);
  const room = last !== undefined && (rules[last]?.set?.length ?? 0) < maxCalcs;
  return room || rules.length < maxRules;
}

/** Adds an "On answer" calculation: to the last calculations-only rule, or a new one. */
export function addAlwaysCalc(rules: readonly Rule[], calc: Calc, maxCalcs: number): Rule[] {
  const last = ruleSlots(rules).onAnswer.at(-1);
  if (last === undefined || (rules[last]?.set?.length ?? 0) >= maxCalcs)
    return [...rules, { set: [calc] }];
  return rules.map((r, i) => (i === last ? { ...r, set: [...(r.set ?? []), calc] } : r));
}

/** Replaces calculation `k` of rule `r`. */
export function updateCalc(rules: readonly Rule[], r: number, k: number, calc: Calc): Rule[] {
  return rules.map((x, i) =>
    i === r ? { ...x, set: (x.set ?? []).map((c, j) => (j === k ? calc : c)) } : x,
  );
}

/** Removes calculation `k` of rule `r`; a rule left with nothing to do goes too. */
export function removeCalc(rules: readonly Rule[], r: number, k: number): Rule[] {
  const rule = rules[r];
  if (!rule) return [...rules];
  const set = (rule.set ?? []).filter((_, j) => j !== k);
  if (set.length === 0 && !rule.jump && !rule.when) return rules.filter((_, i) => i !== r);
  return rules.map((x, i) => {
    if (i !== r) return x;
    const { set: _old, ...rest } = x;
    return set.length ? { ...rest, set } : rest;
  });
}

/** Swaps two rules, as moving a card up or down past its neighbour. */
export function swapRules(rules: readonly Rule[], a: number, b: number): Rule[] {
  const next = [...rules];
  const x = next[a];
  const y = next[b];
  if (!x || !y) return next;
  next[a] = y;
  next[b] = x;
  return next;
}

/** Puts a copy of rule `r` right after it. */
export function duplicateRule(rules: readonly Rule[], r: number): Rule[] {
  const rule = rules[r];
  if (!rule) return [...rules];
  return [...rules.slice(0, r + 1), structuredClone(rule), ...rules.slice(r + 1)];
}

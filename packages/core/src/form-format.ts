// How a question's settings read to people, the same in the checks, the renderer and the
// responses. No Zod import.

import type { Question } from "./form-questions.ts";
import { OTHER_ID, otherText } from "./form-rules.ts";

const grouped = new Intl.NumberFormat("en-US", { maximumFractionDigits: 20 });
const long = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** Currency signs go before the number, every other unit after it. */
export const unitFirst = (unit: string): boolean => /^\p{Sc}$/u.test(unit);

/** "1,000" */
export const groupedText = (n: number): string => grouped.format(n);

/**
 * A number with its unit: "₹1,000", "1,000 kg", "50%". Without a
 * unit it stays as typed: it may be a year or an order number.
 */
export function numberText(n: number, unit?: string): string {
  if (!unit) return String(n);
  const text = grouped.format(Math.abs(n));
  const minus = n < 0 ? "-" : "";
  if (unitFirst(unit)) return `${minus}${unit}${text}`;
  return `${minus}${text}${unit === "%" ? "" : " "}${unit}`;
}

/** "2026-12-01" as "1 December 2026"; anything else as it is. */
export function dateText(iso: string): string {
  const at = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(at) ? iso : long.format(at);
}

/** The earliest day it is now anywhere on earth, so nobody's own today is refused as past. */
export const earliestToday = (): string =>
  new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function isWeekend(iso: string): boolean {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

/** "Pick 2 to 3", above the options of a question that limits how many; null without limits. */
export function pickWords(q: Question): string | null {
  if (q.type === "picture_choice" && !q.multiple) return null;
  if (q.type !== "multiple_choice" && q.type !== "picture_choice") return null;
  const { minPicks: min, maxPicks: max } = q;
  if (min !== undefined && min > 1) {
    if (max === undefined) return `Pick at least ${min}`;
    return min === max ? `Pick ${min}` : `Pick ${min} to ${max}`;
  }
  return max === undefined ? null : `Pick up to ${max}`;
}

/** Everything a visitor can pick: the options, then "Other" where it is on. */
export function choicesOf(q: Question): { id: string; label: string }[] {
  if (!("options" in q)) return [];
  return "other" in q && q.other
    ? [...q.options, { id: OTHER_ID, label: "Other" }]
    : [...q.options];
}

/** A picked option's words: its label, or what was typed for "Other". */
export function choiceText(q: Question, id: string): string {
  const option = "options" in q ? q.options.find((o) => o.id === id) : undefined;
  return option?.label ?? otherText(id) ?? id;
}

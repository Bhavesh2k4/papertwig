// Form logic: the path walker, conditions and calculations (recall is in form-recall.ts).
// No Zod import, so the renderer can use it in the browser; form-logic-schema.ts checks a definition's
// logic when it is saved. The renderer and the server call the same walk(), so they agree
// on which questions a visitor saw (ARCHITECTURE.md, Submit and Logic).
//
// Logic only moves forward: a jump goes to a later question or an ending, and conditions,
// calculations and recall use earlier questions. So every walk ends after at most one
// step per question.

import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import { compactPhone, OTHER_ID, otherText, PHONE_PATTERN } from "./form-rules.ts";

export type Ref = { answer: string } | { hidden: string } | { var: string };

export const BINARY_OPS = ["add", "subtract", "multiply", "divide", "min", "max"] as const;
export type BinaryOp = (typeof BINARY_OPS)[number];

/** An expression tree, built by the builder from menus (owner, option A). Never parsed text. */
export type Expr =
  | number
  | { answer: string }
  | { var: string }
  | { op: BinaryOp; args: [Expr, Expr] }
  | { op: "round"; args: [Expr] };

export const CONDITION_OPS = [
  "answered",
  "not_answered",
  "equals",
  "not_equals",
  "contains",
  "not_contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "any_of",
  "all_of",
  "none_of",
] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];

export type Condition = { left: Ref; op: ConditionOp; value?: string | number | string[] };
export type ConditionGroup = { match: "all" | "any"; conditions: Condition[] };

export const CALC_OPS = ["set", "add", "subtract", "multiply", "divide"] as const;
export type CalcOp = (typeof CALC_OPS)[number];
export type Calc = { var: string; op: CalcOp; value: Expr };

export type Target = { question: string } | { ending: string };
/** Runs after its question: if `when` holds (or is absent), apply `set`, then maybe jump. */
export type Rule = { when?: ConditionGroup; set?: Calc[]; jump?: Target };

/** How a condition reads an answer; decides which operators fit. */
export type AnswerKind = "text" | "number" | "date" | "choice" | "choices" | "presence";

export function kindOf(q: Question): AnswerKind {
  switch (q.type) {
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
      return "text";
    case "number":
    case "rating":
    case "opinion_scale":
    case "nps":
    case "slider":
      return "number";
    case "date":
      return "date";
    case "single_choice":
    case "dropdown":
      return "choice";
    case "picture_choice":
      return q.multiple ? "choices" : "choice";
    case "multiple_choice":
      return "choices";
    default:
      return "presence";
  }
}

const presence = ["answered", "not_answered"] as const;
const compare = ["equals", "not_equals", "gt", "gte", "lt", "lte"] as const;

/** Operators for each kind of answer. Hidden fields are text; variables use VARIABLE_OPS. */
export const OPERATORS: Record<AnswerKind, readonly ConditionOp[]> = {
  text: [...presence, "equals", "not_equals", "contains", "not_contains"],
  number: [...presence, ...compare],
  date: [...presence, ...compare],
  choice: [...presence, "any_of", "none_of"],
  choices: [...presence, "any_of", "all_of", "none_of"],
  presence,
};
export const VARIABLE_OPS: readonly ConditionOp[] = compare;

export type Walk = {
  /** Ids of the questions the visitor sees, in order. Only these can be required. */
  path: string[];
  /** Answers to questions on the path; others are ignored. */
  answers: Record<string, unknown>;
  hidden: Record<string, string>;
  variables: Record<string, number>;
  /** The ending reached: by a jump, else the first ending; null if the form has none. */
  ending: string | null;
};

type State = {
  answers: Map<string, unknown>;
  hidden: Map<string, string>;
  vars: Map<string, number>;
};

/**
 * Walk the form with the answers given so far. Answers must already be checked per
 * question (renderer state, or readAnswers on the server). A question whose showIf fails
 * is skipped and its rules do not run. On a shown question every matching rule's
 * calculations apply in order, and the first matching rule with a jump decides where to go.
 */
export function walk(
  def: FormDefinition,
  answers: Readonly<Record<string, unknown>>,
  hidden: Readonly<Record<string, string>> = {},
): Walk {
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const state: State = {
    answers: new Map(),
    hidden: new Map((def.hiddenFields ?? []).flatMap((h) => own(hidden, h.id))),
    vars: new Map((def.variables ?? []).map((v) => [v.id, v.initial])),
  };
  const path: string[] = [];
  let ending: string | null = null;
  let i = 0;
  while (i < def.questions.length && ending === null) {
    const q = def.questions[i] as Question;
    let next = i + 1;
    if (!q.showIf || holds(q.showIf, state)) {
      path.push(q.id);
      for (const [id, value] of own(answers, q.id)) {
        if (present(value)) state.answers.set(id, value);
      }
      let jumped = false;
      for (const rule of q.rules ?? []) {
        if (rule.when && !holds(rule.when, state)) continue;
        for (const calc of rule.set ?? []) apply(calc, state);
        if (!rule.jump || jumped) continue;
        jumped = true;
        if ("ending" in rule.jump) ending = rule.jump.ending;
        else next = Math.max(next, index.get(rule.jump.question) ?? next);
      }
    }
    i = next;
  }
  return {
    path,
    answers: Object.fromEntries(state.answers),
    hidden: Object.fromEntries(state.hidden),
    variables: Object.fromEntries(state.vars),
    ending: ending ?? def.endings?.[0]?.id ?? null,
  };
}

function own<T>(obj: Readonly<Record<string, T>>, key: string): [string, T][] {
  return Object.hasOwn(obj, key) ? [[key, obj[key] as T]] : [];
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

function holds(group: ConditionGroup, state: State): boolean {
  const test = (c: Condition) => check(c, state);
  return group.match === "all" ? group.conditions.every(test) : group.conditions.some(test);
}

function read(ref: Ref, state: State): unknown {
  if ("answer" in ref) return state.answers.get(ref.answer);
  if ("hidden" in ref) return state.hidden.get(ref.hidden);
  return state.vars.get(ref.var);
}

const norm = (s: string) => s.trim().toLowerCase();
/** Phone answers are stored without spaces, so what they are compared with loses them too. */
const wanted = (want: string, v: string) => norm(PHONE_PATTERN.test(v) ? compactPhone(want) : want);
/** 0.1 + 0.7 is 0.7999999999999999: compare decimals without that error. */
const exact = (n: number) => (Number.isInteger(n) ? n : Number(n.toPrecision(12)));

const check = (c: Condition, state: State) => checkValue(c, read(c.left, state));

/** Whether `v` passes the check. Any check of a missing answer fails, except not_answered. */
export function checkValue(c: Condition, value: unknown): boolean {
  const v = typeof value === "number" ? exact(value) : value;
  if (c.op === "answered") return present(v);
  if (c.op === "not_answered") return !present(v);
  if (!present(v)) return false;
  const want = typeof c.value === "number" ? exact(c.value) : c.value;
  switch (c.op) {
    case "equals":
    case "not_equals": {
      const same =
        typeof v === "string" && typeof want === "string"
          ? norm(v) === wanted(want, v)
          : v === want;
      const comparable = typeof v === typeof want;
      return comparable && (c.op === "equals" ? same : !same);
    }
    case "contains":
    case "not_contains": {
      if (typeof v !== "string" || typeof want !== "string") return false;
      const has = norm(v).includes(wanted(want, v));
      return c.op === "contains" ? has : !has;
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      // Numbers, or ISO dates, which order correctly as strings.
      const same =
        (typeof v === "number" && typeof want === "number") ||
        (typeof v === "string" && typeof want === "string");
      if (!same) return false;
      const a = v as number | string;
      const b = want as number | string;
      return c.op === "gt" ? a > b : c.op === "gte" ? a >= b : c.op === "lt" ? a < b : a <= b;
    }
    case "any_of":
    case "all_of":
    case "none_of": {
      if (!Array.isArray(want)) return false;
      // "Other" is one choice, whatever was typed for it.
      const picked = (Array.isArray(v) ? v : [v]).map((id) =>
        typeof id === "string" && otherText(id) !== null ? OTHER_ID : id,
      );
      if (c.op === "all_of") return want.every((id) => picked.includes(id));
      const any = picked.some((id) => want.includes(id));
      return c.op === "any_of" ? any : !any;
    }
  }
}

function apply(calc: Calc, state: State): void {
  const now = state.vars.get(calc.var) ?? 0;
  state.vars.set(calc.var, calculate(calc.op, now, evaluate(calc.value, state)));
}

/** A variable's new value after one calculation. */
export function calculate(op: CalcOp, now: number, value: number): number {
  if (op === "set") return bounded(value);
  return op === "divide" ? divide(now, value) : arith(op, now, value);
}

/** Evaluate an expression tree. Missing or non-number answers count as 0. */
export function evaluate(e: Expr, state: Pick<State, "answers" | "vars">): number {
  if (typeof e === "number") return bounded(e);
  if ("answer" in e) {
    const v = state.answers.get(e.answer);
    return typeof v === "number" ? bounded(v) : 0;
  }
  if ("var" in e) return state.vars.get(e.var) ?? 0;
  if (e.op === "round") return bounded(Math.round(evaluate(e.args[0], state)));
  const a = evaluate(e.args[0], state);
  const b = evaluate(e.args[1], state);
  if (e.op === "divide") return divide(a, b);
  if (e.op === "min") return Math.min(a, b);
  if (e.op === "max") return Math.max(a, b);
  return arith(e.op, a, b);
}

function arith(op: "add" | "subtract" | "multiply", a: number, b: number): number {
  return bounded(op === "add" ? a + b : op === "subtract" ? a - b : a * b);
}

/** Division by zero gives 0 rather than Infinity. */
function divide(a: number, b: number): number {
  return b === 0 ? 0 : bounded(a / b);
}

/** Keep results finite and within the safe-integer range; -0 becomes 0. */
function bounded(n: number): number {
  if (Number.isNaN(n)) return 0;
  const m = Math.max(-Number.MAX_SAFE_INTEGER, Math.min(Number.MAX_SAFE_INTEGER, n));
  return m === 0 ? 0 : m;
}

// fast-check generators for forms with logic: valid by construction (conditions look back,
// jumps go forward, operators fit the answer). Test-only.

import fc from "fast-check";
import { definition, label } from "./form.arbitraries.ts";
import type { FormDefinition } from "./form.ts";
import {
  type Condition,
  type ConditionGroup,
  type Expr,
  kindOf,
  OPERATORS,
  type Rule,
  VARIABLE_OPS,
} from "./form-logic.ts";
import type { Question } from "./form-questions.ts";

const VARS = ["score", "total"];
const HIDDEN = ["utm-source", "ref"];
const ENDINGS = ["end-a", "end-b", "end-c"];

const isoDate = fc
  .integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2030, 11, 31) })
  .map((t) => new Date(t).toISOString().slice(0, 10));

function valueFor(q: Question | "hidden" | "var", op: string): fc.Arbitrary<Condition["value"]> {
  if (op === "answered" || op === "not_answered") return fc.constant(undefined);
  if (q === "var") return fc.integer({ min: -5, max: 20 });
  if (q === "hidden") return label;
  const kind = kindOf(q);
  if (kind === "text") return label;
  if (kind === "number") return fc.integer({ min: -5, max: 20 });
  if (kind === "date") return isoDate;
  const ids = "options" in q ? q.options.map((o) => o.id) : [];
  return fc.subarray(ids, { minLength: 1 });
}

/** A condition on question `last` or an earlier one, a hidden field or a variable. */
function condition(qs: readonly Question[], last: number): fc.Arbitrary<Condition> {
  const earlier = qs.slice(0, last + 1);
  const options: fc.Arbitrary<Condition>[] = [
    fc
      .constantFrom(...HIDDEN)
      .chain((hidden) =>
        fc
          .constantFrom(...OPERATORS.text)
          .chain((op) => valueFor("hidden", op).map((value) => ({ left: { hidden }, op, value }))),
      ),
    fc
      .constantFrom(...VARS)
      .chain((v) =>
        fc
          .constantFrom(...VARIABLE_OPS)
          .chain((op) => valueFor("var", op).map((value) => ({ left: { var: v }, op, value }))),
      ),
  ];
  if (earlier.length > 0) {
    options.push(
      fc
        .constantFrom(...earlier)
        .chain((q) =>
          fc
            .constantFrom(...OPERATORS[kindOf(q)])
            .chain((op) => valueFor(q, op).map((value) => ({ left: { answer: q.id }, op, value }))),
        ),
    );
  }
  return fc.oneof(...options).map((c) => (c.value === undefined ? { left: c.left, op: c.op } : c));
}

function group(qs: readonly Question[], last: number): fc.Arbitrary<ConditionGroup> {
  return fc.record({
    match: fc.constantFrom("all" as const, "any" as const),
    conditions: fc.array(condition(qs, last), { minLength: 1, maxLength: 3 }),
  });
}

function expr(qs: readonly Question[], last: number, depth: number): fc.Arbitrary<Expr> {
  const numeric = qs.slice(0, last + 1).filter((q) => kindOf(q) === "number");
  const leaves: fc.Arbitrary<Expr>[] = [
    fc.integer({ min: -10, max: 10 }),
    fc.constantFrom(...VARS).map((v) => ({ var: v })),
  ];
  if (numeric.length > 0) leaves.push(fc.constantFrom(...numeric).map((q) => ({ answer: q.id })));
  const leaf = fc.oneof(...leaves);
  if (depth <= 1) return leaf;
  const inner = expr(qs, last, depth - 1);
  return fc.oneof(
    { weight: 2, arbitrary: leaf },
    fc
      .tuple(fc.constantFrom("add", "subtract", "multiply", "divide", "min", "max"), inner, inner)
      .map(([op, a, b]): Expr => ({ op, args: [a, b] }) as Expr),
    inner.map((a): Expr => ({ op: "round", args: [a] })),
  );
}

function rule(def: FormDefinition, i: number): fc.Arbitrary<Rule> {
  const qs = def.questions;
  // Later questions a jump may land on; in sections, only the first of a section.
  const targets = qs
    .map((q, k) => ({ q, k }))
    .filter(({ k }) => k > i)
    .filter(({ q, k }) => def.layout !== "sections" || qs[k - 1]?.section !== q.section)
    .map(({ q }) => ({ question: q.id }));
  const jump = fc.oneof(
    fc.constantFrom(...ENDINGS).map((ending) => ({ ending })),
    ...(targets.length > 0 ? [fc.constantFrom(...targets)] : []),
  );
  const calc = fc.record({
    var: fc.constantFrom(...VARS),
    op: fc.constantFrom("set", "add", "subtract", "multiply", "divide" as const),
    value: expr(qs, i, 3),
  });
  return fc
    .record({
      when: fc.option(group(qs, i), { nil: undefined }),
      set: fc.option(fc.array(calc, { minLength: 1, maxLength: 3 }), { nil: undefined }),
      jump: fc.option(jump, { nil: undefined, freq: 3 }),
    })
    .map((r) =>
      r.set === undefined && r.jump === undefined ? { ...r, jump: { ending: "end-a" } } : r,
    )
    .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as Rule);
}

const usesReservedId = (def: FormDefinition) =>
  def.questions.some((q) => VARS.includes(q.id) || HIDDEN.includes(q.id));

/** A valid form whose questions carry random show/hide rules, calculations and jumps. */
export const logicForm: fc.Arbitrary<FormDefinition> = definition
  .filter((def) => !usesReservedId(def))
  .chain((def) =>
    fc
      .tuple(
        ...def.questions.map((_, i) =>
          fc.record({
            showIf: fc.option(group(def.questions, i - 1), { nil: undefined, freq: 2 }),
            rules: fc.option(fc.array(rule(def, i), { minLength: 1, maxLength: 3 }), {
              nil: undefined,
            }),
          }),
        ),
      )
      .map(
        (logic): FormDefinition => ({
          ...def,
          hiddenFields: HIDDEN.map((id) => ({ id })),
          variables: VARS.map((id) => ({ id, initial: 0 })),
          endings: ENDINGS.map((id) => ({ id, title: `Ending ${id}` })),
          questions: def.questions.map((q, i) => {
            const extra = logic[i];
            // showIf on the first question could only use hidden fields and variables.
            const out: Question = { ...q };
            if (extra?.showIf) out.showIf = extra.showIf;
            if (extra?.rules) out.rules = extra.rules;
            return out;
          }),
        }),
      ),
  );

/** Hidden-field values a link might carry. */
export const hiddenValues = fc.record({ "utm-source": label, ref: label }, { requiredKeys: [] });

"use client";

import type { Expr, FormDefinition } from "@papertwig/core";
import { kindOf } from "@papertwig/core/form-logic";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { NumberField, SelectField } from "./controls";

// A calculation's value, built from menus (DECISIONS, slice 2: never typed formulas). Each
// level is one menu: a number, an earlier number answer, a variable, or an operation whose
// parts are menus again, down to the depth cap.

const OPS = {
  add: "plus",
  subtract: "minus",
  multiply: "times",
  divide: "divided by",
  min: "smaller of",
  max: "larger of",
  round: "rounded",
} as const;
type Op = keyof typeof OPS;

function kindOfExpr(e: Expr): string {
  if (typeof e === "number") return "number";
  if ("answer" in e) return `answer:${e.answer}`;
  if ("var" in e) return `var:${e.var}`;
  return `op:${e.op}`;
}

export function ExpressionEditor({
  label,
  value,
  onChange,
  draft,
  last,
  depth = 1,
}: {
  label: string;
  value: Expr;
  onChange: (e: Expr) => void;
  draft: FormDefinition;
  /** Index of the last question the expression may use. */
  last: number;
  depth?: number;
}) {
  const numeric = draft.questions.slice(0, last + 1).filter((q) => kindOf(q) === "number");
  const vars = draft.variables ?? [];
  const current = kindOfExpr(value);
  const canNest = depth < L.expressionDepth;

  const pick = (k: string) => {
    if (k === current) return;
    if (k === "number") return onChange(0);
    const [type, id = ""] = k.split(":");
    if (type === "answer") return onChange({ answer: id });
    if (type === "var") return onChange({ var: id });
    const op = id as Op;
    // Keep a plain value as the first part, so wrapping it does not lose it. An operation
    // is not kept: nesting it one level deeper could pass the depth cap.
    const keep: Expr = typeof value === "number" || !("op" in value) ? value : 0;
    if (op === "round") return onChange({ op, args: [keep] });
    return onChange({ op, args: [keep, 0] });
  };

  return (
    <div className="grid gap-2 border-l-2 border-input pl-3">
      <SelectField label={label} value={current} onChange={pick}>
        <option value="number">A number</option>
        {current.startsWith("answer:") && !numeric.some((q) => current === `answer:${q.id}`) ? (
          <option value={current}>Not available here ({current.slice(7)})</option>
        ) : null}
        {numeric.length ? (
          <optgroup label="Answer to">
            {numeric.map((q) => (
              <option key={q.id} value={`answer:${q.id}`}>
                {q.label}
              </option>
            ))}
          </optgroup>
        ) : null}
        {vars.length ? (
          <optgroup label="Variable">
            {vars.map((v) => (
              <option key={v.id} value={`var:${v.id}`}>
                {v.id}
              </option>
            ))}
          </optgroup>
        ) : null}
        {canNest || current.startsWith("op:") ? (
          <optgroup label="Work out">
            {(Object.keys(OPS) as Op[]).map((op) => (
              <option key={op} value={`op:${op}`}>
                {OPS[op]}…
              </option>
            ))}
          </optgroup>
        ) : null}
      </SelectField>
      {typeof value === "number" ? (
        <NumberField label={`${label}: number`} value={value} onChange={(n) => onChange(n ?? 0)} />
      ) : "op" in value ? (
        value.op === "round" ? (
          <ExpressionEditor
            label={`${label}, value to round`}
            value={value.args[0]}
            onChange={(a) => onChange({ op: "round", args: [a] })}
            draft={draft}
            last={last}
            depth={depth + 1}
          />
        ) : (
          (() => {
            const op = value.op;
            const [a, b] = value.args;
            return (
              <>
                <ExpressionEditor
                  label={`${label}, first part`}
                  value={a}
                  onChange={(x) => onChange({ op, args: [x, b] })}
                  draft={draft}
                  last={last}
                  depth={depth + 1}
                />
                <ExpressionEditor
                  label={`${label}, second part`}
                  value={b}
                  onChange={(x) => onChange({ op, args: [a, x] })}
                  draft={draft}
                  last={last}
                  depth={depth + 1}
                />
              </>
            );
          })()
        )
      ) : null}
    </div>
  );
}

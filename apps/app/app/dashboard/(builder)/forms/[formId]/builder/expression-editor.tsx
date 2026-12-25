"use client";

import type { Expr, FormDefinition } from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import { kindOf } from "@papertwig/core/form-logic";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type * as React from "react";
import { CompactNumber, CompactSelect } from "./logic-controls";

// A calculation's value, built from menus (DECISIONS, slice 2: never typed formulas), in the
// Logic panel's compact controls. One menu picks a number, a number answer, a variable or
// an operation; an operation's parts are menus again, indented under it, down to the cap.

const OPS = {
  add: "a sum…",
  subtract: "a difference…",
  multiply: "a product…",
  divide: "a division…",
  min: "the smaller of…",
  max: "the larger of…",
  round: "rounded…",
} as const;
type Op = keyof typeof OPS;
/** What stands between an operation's two parts. */
const BETWEEN: Record<Exclude<Op, "round">, string> = {
  add: "plus",
  subtract: "minus",
  multiply: "times",
  divide: "divided by",
  min: "and",
  max: "and",
};

export function exprKey(e: Expr): string {
  if (typeof e === "number") return "number";
  if ("answer" in e) return `answer:${e.answer}`;
  if ("var" in e) return `var:${e.var}`;
  return `op:${e.op}`;
}

export type ExprChoice = {
  group: "" | "Answer" | "Variable" | "Work out";
  key: string;
  text: string;
};

/** What a value may be here; an operation only below the depth cap (or if it is one now). */
export function exprChoices(
  draft: FormDefinition,
  last: number,
  self: string,
  depth: number,
  current: Expr,
): ExprChoice[] {
  const now = exprKey(current);
  const numeric = draft.questions.slice(0, last + 1).filter((q) => kindOf(q) === "number");
  const out: ExprChoice[] = [
    { group: "", key: "number", text: "A number" },
    ...numeric.map((q) => ({
      group: "Answer" as const,
      key: `answer:${q.id}`,
      text: q.id === self ? "This answer" : `${draft.questions.indexOf(q) + 1}. ${questionName(q)}`,
    })),
    ...(draft.variables ?? []).map((v) => ({
      group: "Variable" as const,
      key: `var:${v.id}`,
      text: v.id,
    })),
  ];
  if (depth < L.expressionDepth || now.startsWith("op:"))
    for (const op of Object.keys(OPS) as Op[])
      out.push({ group: "Work out", key: `op:${op}`, text: OPS[op] });
  return out;
}

/** The value a choice makes; a plain value becomes the first part of a new operation. */
export function pickExpr(key: string, current: Expr): Expr {
  if (key === exprKey(current)) return current;
  if (key === "number") return 0;
  const [type, id = ""] = key.split(":");
  if (type === "answer") return { answer: id };
  if (type === "var") return { var: id };
  const op = id as Op;
  // An operation is not kept: nesting it one level deeper could pass the depth cap.
  const keep: Expr = typeof current === "number" || !("op" in current) ? current : 0;
  return op === "round" ? { op, args: [keep] } : { op, args: [keep, 0] };
}

/** A compact select of the choices, grouped, naming a value that is no longer allowed. */
export function ExprSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string;
  choices: ExprChoice[];
  onChange: (key: string) => void;
}) {
  const known = choices.some((c) => c.key === value);
  const groups = ["", "Answer", "Variable", "Work out"] as const;
  return (
    <CompactSelect
      label={label}
      value={value}
      onChange={onChange}
      invalid={!known}
      className="max-w-44"
    >
      {known ? null : <option value={value}>Not available here</option>}
      {groups.map((g) => {
        const list = choices.filter((c) => c.group === g);
        const options = list.map((c) => (
          <option key={c.key} value={c.key}>
            {c.text}
          </option>
        ));
        if (!list.length) return null;
        return g === "" ? (
          options
        ) : (
          <optgroup key={g} label={g}>
            {options}
          </optgroup>
        );
      })}
    </CompactSelect>
  );
}

type Props = {
  /** Names every control: "Rule 1, calculation 1: value". */
  label: string;
  value: Expr;
  onChange: (e: Expr) => void;
  draft: FormDefinition;
  /** Index of the last question the value may use. */
  last: number;
  /** The question the calculation runs after: its answer is "This answer". */
  self: string;
  depth?: number;
};

/** One value: its menu (and a number box), with its parts under it. */
export function ExpressionEditor({ label, value, onChange, draft, last, self, depth = 1 }: Props) {
  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <ExprSelect
          label={label}
          value={exprKey(value)}
          choices={exprChoices(draft, last, self, depth, value)}
          onChange={(k) => onChange(pickExpr(k, value))}
        />
        {typeof value === "number" ? (
          <CompactNumber
            label={`${label}: number`}
            value={value}
            onChange={(n) => n !== undefined && onChange(n)}
          />
        ) : null}
      </div>
      <ExprParts
        label={label}
        value={value}
        onChange={onChange}
        draft={draft}
        last={last}
        self={self}
        depth={depth}
      />
    </div>
  );
}

/** An operation's parts, indented under it; nothing for a plain value. */
export function ExprParts({ label, value, onChange, draft, last, self, depth = 1 }: Props) {
  if (typeof value === "number" || !("op" in value)) return null;
  const part = (name: string, v: Expr, set: (x: Expr) => void) => (
    <ExpressionEditor
      label={`${label}, ${name}`}
      value={v}
      onChange={set}
      draft={draft}
      last={last}
      self={self}
      depth={depth + 1}
    />
  );
  let parts: React.ReactNode;
  if (value.op === "round") {
    parts = part("value to round", value.args[0], (a) => onChange({ op: "round", args: [a] }));
  } else {
    const op = value.op;
    const [a, b] = value.args;
    parts = (
      <>
        {part("first part", a, (x) => onChange({ op, args: [x, b] }))}
        <span className="text-[0.8125rem] text-muted-foreground">{BETWEEN[op]}</span>
        {part("second part", b, (x) => onChange({ op, args: [a, x] }))}
      </>
    );
  }
  return <div className="ml-1 grid gap-1.5 border-l-2 border-border pl-2.5">{parts}</div>;
}

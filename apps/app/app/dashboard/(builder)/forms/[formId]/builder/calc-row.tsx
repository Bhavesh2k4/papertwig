"use client";

import type { Calc, FormDefinition } from "@papertwig/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { ChevronDownIcon } from "lucide-react";
import { ExprParts, ExprSelect, exprChoices, exprKey, pickExpr } from "./expression-editor";
import { CompactNumber, CompactSelect, RemoveButton } from "./logic-controls";

// One calculation in a line : "[Add] [10] [to score]". The words
// follow the operation, so it reads as a sentence: "Add 10 to score", "Subtract 2 from
// score", "Multiply score by 2", "Set score to 0". The value is a number by default; its
// menu swaps in an answer, a variable or an operation, whose parts go under the line.

const OPS: { op: Calc["op"]; text: string }[] = [
  { op: "add", text: "Add" },
  { op: "subtract", text: "Subtract" },
  { op: "multiply", text: "Multiply" },
  { op: "divide", text: "Divide" },
  { op: "set", text: "Set" },
];

export function CalcRow({
  draft,
  calc: c,
  name,
  self,
  last,
  onChange,
  onRemove,
}: {
  draft: FormDefinition;
  calc: Calc;
  /** Names every control: "Rule 1, calculation 1". */
  name: string;
  /** The question the calculation runs after: its answer is "This answer". */
  self: string;
  /** Index of the last question the value may use. */
  last: number;
  onChange: (c: Calc) => void;
  onRemove: () => void;
}) {
  const vars = draft.variables ?? [];
  const valueLabel = `${name}: value`;
  const choices = exprChoices(draft, last, self, 1, c.value);
  const pick = (k: string) => onChange({ ...c, value: pickExpr(k, c.value) });

  const value =
    typeof c.value === "number" ? (
      <span className="inline-flex shrink-0">
        <CompactNumber
          label={`${name}: number`}
          value={c.value}
          onChange={(n) => n !== undefined && onChange({ ...c, value: n })}
          className="w-16 rounded-r-none"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${name}: use an answer, a variable or a formula`}
            className="-ml-px inline-flex h-9 w-7 items-center justify-center rounded-r-sm border border-input/50 bg-card text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:w-8"
          >
            <ChevronDownIcon aria-hidden className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            {choices
              .filter((x) => x.key !== "number")
              .map((x) => (
                <DropdownMenuItem key={x.key} onClick={() => pick(x.key)}>
                  {x.group === "Work out" ? `Work out: ${x.text}` : x.text}
                </DropdownMenuItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </span>
    ) : (
      <ExprSelect label={valueLabel} value={exprKey(c.value)} choices={choices} onChange={pick} />
    );

  const varSelect = (prefix: string) => (
    <CompactSelect
      label={`${name}: variable`}
      value={c.var}
      invalid={!vars.some((v) => v.id === c.var)}
      onChange={(v) => onChange({ ...c, var: v })}
      className="max-w-40"
    >
      {vars.some((v) => v.id === c.var) ? null : (
        <option value={c.var}>
          {prefix}
          {c.var} (missing)
        </option>
      )}
      {vars.map((v) => (
        <option key={v.id} value={v.id}>
          {prefix}
          {v.id}
        </option>
      ))}
    </CompactSelect>
  );
  const word = (text: string) => <span className="text-sm">{text}</span>;
  const parts =
    c.op === "add" ? (
      <>
        {value}
        {varSelect("to ")}
      </>
    ) : c.op === "subtract" ? (
      <>
        {value}
        {varSelect("from ")}
      </>
    ) : (
      <>
        {varSelect("")}
        {word(c.op === "set" ? "to" : "by")}
        {value}
      </>
    );

  return (
    <div className="grid gap-1.5">
      <div className="flex items-start gap-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <CompactSelect
            label={`${name}: change`}
            value={c.op}
            onChange={(op) => onChange({ ...c, op: op as Calc["op"] })}
          >
            {OPS.map((o) => (
              <option key={o.op} value={o.op}>
                {o.text}
              </option>
            ))}
          </CompactSelect>
          {parts}
        </div>
        <RemoveButton
          className="mt-1 pointer-coarse:mt-0"
          label={`Remove ${name.toLowerCase()}`}
          onClick={onRemove}
        />
      </div>
      {typeof c.value !== "number" && "op" in c.value ? (
        <ExprParts
          label={valueLabel}
          value={c.value}
          draft={draft}
          last={last}
          self={self}
          onChange={(value) => onChange({ ...c, value })}
        />
      ) : null}
    </div>
  );
}

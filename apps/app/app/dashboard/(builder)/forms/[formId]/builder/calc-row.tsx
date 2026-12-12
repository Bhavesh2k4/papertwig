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
import { CompactNumber, CompactSelect, Keyword, RemoveButton } from "./logic-controls";

// One calculation in a line (owner's Logic mockups): "Also [Add] [10] [to score]". The words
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
  keyword,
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
  /** "Also" on a card's first calculation; nothing (indented) after it. */
  keyword?: string;
  onChange: (c: Calc) => void;
  /** Left out when the calculation may not go (it is all its rule does). */
  onRemove: (() => void) | undefined;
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
          onChange={(n) => onChange({ ...c, value: n ?? 0 })}
          className="w-[52px] rounded-r-none"
        />
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${name}: use an answer, a variable or a formula`}
            className="-ml-px inline-flex h-[30px] w-5 items-center justify-center rounded-r-[7px] border border-input/50 bg-card text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:w-8"
          >
            <ChevronDownIcon aria-hidden className="size-3" />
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
      className="max-w-[8.5rem]"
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
  const word = (text: string) => <span className="text-[0.78125rem]">{text}</span>;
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
        {keyword === undefined ? null : (
          <span className="flex h-[30px] items-center pointer-coarse:h-11">
            <Keyword>{keyword}</Keyword>
          </span>
        )}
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
        <span className="flex h-[30px] items-center pointer-coarse:h-11">
          <RemoveButton
            label={`Remove ${name.toLowerCase()}`}
            onClick={() => onRemove?.()}
            disabled={!onRemove}
          />
        </span>
      </div>
      {typeof c.value !== "number" && "op" in c.value ? (
        <div className={keyword === undefined ? "" : "pl-[50px]"}>
          <ExprParts
            label={valueLabel}
            value={c.value}
            draft={draft}
            last={last}
            self={self}
            onChange={(value) => onChange({ ...c, value })}
          />
        </div>
      ) : null}
    </div>
  );
}

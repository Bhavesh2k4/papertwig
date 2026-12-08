"use client";

import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import { useState } from "react";
import { optionRow } from "./choice-questions";
import { Radio } from "./radio";
import type { QuestionProps } from "./types";

/**
 * One group per row, stacked, so a 7-column matrix still fits a 390px screen without
 * sideways scrolling. Each row is named by its own label.
 */
export function Matrix({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"matrix">) {
  const cells =
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const set = (row: string, cell: unknown) => onChange({ ...cells, [row]: cell });
  return (
    <div className="grid gap-4">
      {q.rows.map((row) => {
        const rowLabel = `${inputId}-${row.id}`;
        const cell = cells[row.id];
        return (
          <div key={row.id} className="grid gap-2">
            <p id={rowLabel} className="font-medium">
              {row.label}
            </p>
            {q.multiple ? (
              <fieldset
                aria-labelledby={rowLabel}
                className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
              >
                {q.columns.map((col) => {
                  const list = Array.isArray(cell) ? cell.filter((x) => typeof x === "string") : [];
                  return (
                    <Label key={col.id} className={optionRow}>
                      <Checkbox
                        checked={list.includes(col.id)}
                        onCheckedChange={(on) =>
                          set(row.id, on ? [...list, col.id] : list.filter((x) => x !== col.id))
                        }
                        aria-describedby={describedBy}
                      />
                      {col.label}
                    </Label>
                  );
                })}
              </fieldset>
            ) : (
              <fieldset
                aria-labelledby={rowLabel}
                className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0"
              >
                {q.columns.map((col) => (
                  <Label key={col.id} className={optionRow}>
                    <Radio
                      name={rowLabel}
                      value={col.id}
                      picked={cell === col.id}
                      onPick={() => set(row.id, col.id)}
                      invalid={invalid}
                      required={q.required}
                    />
                    {col.label}
                  </Label>
                ))}
              </fieldset>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Up and down buttons rather than drag and drop: they work by keyboard and touch with no
 * library (owner, slice 3 plan). Moving an option answers the question; so does "Keep
 * this order" for a visitor happy with the order shown.
 */
export function Ranking({ question: q, value, onChange, describedBy }: QuestionProps<"ranking">) {
  const ids = q.options.map((o) => o.id);
  const ranked =
    Array.isArray(value) && value.length === ids.length && ids.every((id) => value.includes(id))
      ? (value as string[])
      : null;
  const order = ranked ?? ids;
  const label = new Map(q.options.map((o) => [o.id, o.label]));
  const [moved, setMoved] = useState("");
  const move = (i: number, by: -1 | 1) => {
    const next = [...order];
    const [item] = next.splice(i, 1);
    if (item === undefined || i + by < 0 || i + by >= order.length) return;
    next.splice(i + by, 0, item);
    onChange(next);
    setMoved(`${label.get(item)} is now number ${i + by + 1} of ${order.length}.`);
  };
  return (
    <div className="grid gap-2">
      <ol className="grid gap-2" aria-describedby={describedBy}>
        {order.map((id, i) => (
          <li key={id} className={`${optionRow} cursor-default justify-between`}>
            <span>
              <span className="mr-2 font-semibold tabular-nums">{i + 1}.</span>
              {label.get(id)}
            </span>
            <span className="flex gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                disabled={i === 0}
                focusableWhenDisabled
                aria-label={`Move ${label.get(id)} up`}
                onClick={() => move(i, -1)}
              >
                <ArrowUpIcon aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                disabled={i === order.length - 1}
                focusableWhenDisabled
                aria-label={`Move ${label.get(id)} down`}
                onClick={() => move(i, 1)}
              >
                <ArrowDownIcon aria-hidden />
              </Button>
            </span>
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="sr-only">
        {moved}
      </p>
      {ranked ? null : (
        <Button
          type="button"
          variant="outline"
          className="h-11 justify-self-start"
          onClick={() => onChange(order)}
        >
          Keep this order
        </Button>
      )}
    </div>
  );
}

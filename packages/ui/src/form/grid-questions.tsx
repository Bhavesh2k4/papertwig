"use client";

import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { optionRow } from "./choice-rows";
import { Radio } from "./radio";
import type { QuestionProps } from "./types";
import { useRowDrag } from "./use-row-drag";

/** How many columns share a line on a phone: all of up to four, else two even lines. */
function phoneColumns(labels: readonly string[]): number {
  const n = labels.length;
  if (labels.some((l) => l.length > 9)) return 2;
  return n > 4 ? Math.ceil(n / 2) : n;
}

/**
 * A table on a wide stage. On a phone each row is a group of its own, its columns in even
 * boxes under its label, so seven columns still fit 390px without sideways scrolling.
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
  const columns = {
    "--wide": q.columns.length,
    "--narrow": phoneColumns(q.columns.map((c) => c.label)),
  } as CSSProperties;
  const line = "@xl:grid @xl:grid-cols-[minmax(0,1.6fr)_repeat(var(--wide),minmax(0,1fr))]";
  return (
    <div style={columns} className="grid gap-6 @xl:gap-0">
      <div aria-hidden className={cn("hidden items-end pb-2", line)}>
        <span />
        {q.columns.map((col) => (
          <span
            key={col.id}
            className="px-1 text-center text-sm leading-tight wrap-break-word text-muted-foreground"
          >
            {col.label}
          </span>
        ))}
      </div>
      {q.rows.map((row) => {
        const rowLabel = `${inputId}-${row.id}`;
        const cell = cells[row.id];
        const list = Array.isArray(cell) ? cell.filter((x) => typeof x === "string") : [];
        return (
          <div key={row.id} className={cn("items-center @xl:border-t @xl:border-input/40", line)}>
            <p id={rowLabel} className="font-medium wrap-break-word @max-xl:mb-2 @xl:py-3 @xl:pr-3">
              {row.label}
            </p>
            <fieldset
              aria-labelledby={rowLabel}
              className="col-[2/-1] m-0 grid min-w-0 grid-cols-[repeat(var(--narrow),minmax(0,1fr))] gap-2 border-0 p-0 @xl:grid-cols-[repeat(var(--wide),minmax(0,1fr))] @xl:gap-0"
            >
              {q.columns.map((col) => (
                <Label
                  key={col.id}
                  className={cn(
                    optionRow,
                    "flex-col justify-center gap-1.5 px-1.5 text-center text-sm @xl:min-h-12 @xl:border-transparent @xl:bg-transparent @xl:has-checked:border-transparent @xl:has-data-checked:border-transparent",
                  )}
                >
                  {q.multiple ? (
                    <Checkbox
                      checked={list.includes(col.id)}
                      onCheckedChange={(on) =>
                        set(row.id, on ? [...list, col.id] : list.filter((x) => x !== col.id))
                      }
                      aria-describedby={describedBy}
                    />
                  ) : (
                    <Radio
                      name={rowLabel}
                      value={col.id}
                      picked={cell === col.id}
                      onPick={() => set(row.id, col.id)}
                      invalid={invalid}
                      required={q.required}
                    />
                  )}
                  <span className="max-w-full wrap-break-word @xl:sr-only">{col.label}</span>
                </Label>
              ))}
            </fieldset>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Dragged by its handle, or by a mouse anywhere on the row; the arrows do the same by keyboard,
 * and for anyone who cannot drag. Hand-written, so no library reaches a visitor. Moving an option
 * answers the question; so does "Keep this order" for a visitor happy with the order shown.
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
  const move = (from: number, to: number) => {
    const next = [...order];
    const [item] = next.splice(from, 1);
    if (item === undefined || to < 0 || to >= order.length) return;
    next.splice(to, 0, item);
    onChange(next);
    setMoved(`${label.get(item)} is now number ${to + 1} of ${order.length}.`);
  };
  const { list, drag, handlers } = useRowDrag(move);
  return (
    <div className="grid gap-2">
      <ol ref={list} className="grid gap-2" aria-describedby={describedBy}>
        {order.map((id, i) => (
          <li
            key={id}
            {...handlers(i)}
            style={drag ? { transform: `translateY(${drag.shift(i)}px)` } : undefined}
            className={cn(
              optionRow,
              "cursor-grab justify-between pl-1 select-none",
              drag && drag.from !== i && "transition-transform duration-200 ease-out",
              drag?.from === i &&
                "z-10 cursor-grabbing border-foreground bg-card shadow-lg transition-none hover:bg-card",
            )}
          >
            <span className="flex min-w-0 items-center">
              <span data-grip className="grid size-11 shrink-0 touch-none place-items-center">
                <GripVerticalIcon aria-hidden className="size-4 text-muted-foreground" />
              </span>
              <span className="mr-2 font-semibold tabular-nums">
                {(drag ? drag.place(i) : i) + 1}.
              </span>
              {label.get(id)}
            </span>
            <span className="flex">
              {(
                [
                  ["up", i - 1, ArrowUpIcon],
                  ["down", i + 1, ArrowDownIcon],
                ] as const
              ).map(([way, to, Icon]) => (
                <Button
                  key={way}
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  className="text-muted-foreground hover:text-foreground"
                  disabled={to < 0 || to >= order.length}
                  focusableWhenDisabled
                  aria-label={`Move ${label.get(id)} ${way}`}
                  onClick={() => move(i, to)}
                >
                  <Icon aria-hidden />
                </Button>
              ))}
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

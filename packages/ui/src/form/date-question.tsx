"use client";

import { dateText } from "@papertwig/core/form-format";
// Loaded only on forms with a date question (ARCHITECTURE.md, performance budgets).
import { Button } from "@papertwig/ui/components/button";
import { Calendar } from "@papertwig/ui/components/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { cn } from "@papertwig/ui/lib/utils";
import { CalendarIcon } from "lucide-react";
import { useState } from "react";
import { lineTrigger } from "./stage";
import { usePopupTheme } from "./theme";
import type { QuestionProps } from "./types";

/** "2026-12-08" to a local Date at midnight, or undefined. */
function fromIso(iso: unknown): Date | undefined {
  if (typeof iso !== "string") return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function toIso(d: Date): string {
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function DateQuestion({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  invalid,
}: QuestionProps<"date">) {
  const [open, setOpen] = useState(false);
  const selected = fromIso(value);
  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const first = fromIso(q.min);
  const min = q.noPast && (!first || first < today) ? today : first;
  const max = fromIso(q.max);
  const now = new Date();
  const disabled = [
    ...(min ? [{ before: min }] : []),
    ...(max ? [{ after: max }] : []),
    ...(q.noWeekends ? [{ dayOfWeek: [0, 6] }] : []),
  ];
  return (
    <div className="flex flex-wrap items-center gap-2 centred:justify-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          id={inputId}
          className={cn(
            lineTrigger,
            "w-auto min-w-60 justify-start",
            !selected && "text-subtle-foreground",
          )}
          aria-labelledby={`${labelId} ${inputId}`}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
        >
          <CalendarIcon aria-hidden className="size-5 shrink-0" />
          {typeof value === "string" && selected ? dateText(value) : "Pick a date"}
        </PopoverTrigger>
        <PopoverContent className="customer-look w-auto p-0" align="start" style={usePopupTheme()}>
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected ?? min ?? now}
            captionLayout="dropdown"
            startMonth={min ?? new Date(now.getFullYear() - 100, 0)}
            endMonth={max ?? new Date(now.getFullYear() + 10, 11)}
            disabled={disabled}
            onSelect={(d) => {
              onChange(d ? toIso(d) : undefined);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {selected && !q.required ? (
        <Button type="button" variant="link" className="h-11" onClick={() => onChange(undefined)}>
          Clear
        </Button>
      ) : null}
    </div>
  );
}

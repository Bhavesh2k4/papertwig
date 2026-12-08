"use client";

import { Button } from "@papertwig/ui/components/button";
import { Slider } from "@papertwig/ui/components/slider";
import { StarIcon } from "lucide-react";
import { radioDot } from "./radio";
import type { QuestionProps } from "./types";

/** A numbered button: the native radio is hidden behind it, so keys work as usual. */
const pill =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-input bg-card text-base font-semibold peer-checked:border-foreground peer-checked:bg-tool peer-checked:text-tool-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-aria-invalid:border-destructive";

function Scale({
  from,
  to,
  value,
  onChange,
  name,
  invalid,
  required,
  itemLabel,
  render,
  ends,
}: {
  from: number;
  to: number;
  value: unknown;
  onChange: (v: unknown) => void;
  name: string;
  invalid: boolean;
  required: boolean;
  itemLabel: (n: number) => string;
  render?: (n: number, on: boolean) => React.ReactNode;
  ends?: [string | undefined, string | undefined];
}) {
  const picked = typeof value === "number" ? value : null;
  const numbers = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        {numbers.map((n) => (
          <label key={n} className="relative">
            <input
              type="radio"
              name={name}
              value={n}
              checked={picked === n}
              onChange={() => onChange(n)}
              required={required}
              aria-label={itemLabel(n)}
              aria-invalid={invalid || undefined}
              className={`${radioDot} peer absolute inset-0 size-full opacity-0`}
            />
            <span aria-hidden className={pill}>
              {render ? render(n, picked !== null && n <= picked) : n}
            </span>
          </label>
        ))}
      </div>
      {ends && (ends[0] || ends[1]) ? (
        <div className="flex justify-between gap-4 text-sm text-muted-foreground">
          <span>{ends[0]}</span>
          <span className="text-right">{ends[1]}</span>
        </div>
      ) : null}
    </div>
  );
}

type Shared = Pick<QuestionProps, "value" | "onChange" | "inputId" | "invalid">;
const shared = ({ value, onChange, inputId, invalid }: Shared) => ({
  value,
  onChange,
  name: inputId,
  invalid,
});

export function Rating(p: QuestionProps<"rating">) {
  return (
    <Scale
      {...shared(p)}
      required={p.question.required}
      from={1}
      to={p.question.scale}
      itemLabel={(n) => `${n} of ${p.question.scale}`}
      render={(_, on) => <StarIcon aria-hidden className={on ? "size-5 fill-current" : "size-5"} />}
    />
  );
}

export function OpinionScale(p: QuestionProps<"opinion_scale">) {
  const q = p.question;
  return (
    <Scale
      {...shared(p)}
      required={q.required}
      from={q.start}
      to={q.end}
      itemLabel={(n) => String(n)}
      ends={[q.startLabel, q.endLabel]}
    />
  );
}

export function Nps(p: QuestionProps<"nps">) {
  return (
    <Scale
      {...shared(p)}
      required={p.question.required}
      from={0}
      to={10}
      itemLabel={(n) => String(n)}
      ends={["Not likely", "Very likely"]}
    />
  );
}

/** Untouched means no answer, not the lowest value: the thumb waits at the start. */
export function SliderQuestion(p: QuestionProps<"slider">) {
  const q = p.question;
  const v = typeof p.value === "number" ? p.value : null;
  return (
    <div className="grid max-w-md gap-2">
      <Slider
        min={q.min}
        max={q.max}
        step={q.step}
        value={[v ?? q.min]}
        onValueChange={(next) => p.onChange(Array.isArray(next) ? next[0] : next)}
        aria-labelledby={p.labelId}
        aria-describedby={p.describedBy}
        aria-invalid={p.invalid || undefined}
      />
      <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
        <span>{q.min}</span>
        <output aria-live="polite" className="font-semibold text-foreground">
          {v === null ? "Not set" : v}
        </output>
        <span>{q.max}</span>
      </div>
      {v !== null && !q.required ? (
        <Button
          type="button"
          variant="link"
          className="h-11 justify-self-start px-0"
          onClick={() => p.onChange(undefined)}
        >
          Clear
        </Button>
      ) : null}
    </div>
  );
}

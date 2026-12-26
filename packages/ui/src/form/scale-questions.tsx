"use client";

import { numberText } from "@papertwig/core/form-format";
import { NPS_ENDS } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Slider } from "@papertwig/ui/components/slider";
import { cn } from "cn";
import { HeartIcon, StarIcon, ThumbsUpIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { radioDot } from "./radio";
import type { QuestionProps } from "./types";

/** What is seen; the native radio lies over it, unseen, so keys work as usual. */
const seen =
  "flex cursor-pointer items-center justify-center peer-aria-invalid:border-destructive peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background";
const numbered =
  "h-12 rounded-lg border border-input bg-muted/30 text-base font-semibold tabular-nums transition-colors group-hover/n:bg-muted";
/** A star in its circle (owner, 2026-12-25: keep the circles). */
const circled = "aspect-square w-full max-w-11 rounded-full border-2 border-input bg-card";

/** The answer and everything before it (owner, 2026-12-25); the answer itself is one number. */
const filled = "border-foreground bg-tool text-tool-foreground group-hover/n:bg-tool";

/** All in one row on a wide stage. On a phone more than seven take two rows, as even as they go. */
const rowOf = (n: number) =>
  ({ "--wide": n, "--narrow": n > 7 ? Math.ceil(n / 2) : n }) as CSSProperties;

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
      <div
        style={rowOf(numbers.length)}
        className={cn(
          "grid grid-cols-[repeat(var(--narrow),minmax(0,1fr))] gap-1.5 @xl:grid-cols-[repeat(var(--wide),minmax(0,1fr))]",
          // Stars stay together; numbers reach from one end's words to the other's.
          render &&
            "justify-self-start centred:justify-self-center @max-xl:w-full @xl:grid-cols-[repeat(var(--wide),2.75rem)]",
        )}
      >
        {numbers.map((n) => {
          const on = picked !== null && n <= picked;
          return (
            <label key={n} className="group/n relative">
              <input
                type="radio"
                name={name}
                value={n}
                checked={picked === n}
                onChange={() => onChange(n)}
                required={required}
                aria-label={itemLabel(n)}
                aria-invalid={invalid || undefined}
                className={`${radioDot} peer absolute inset-0 z-1 size-full opacity-0`}
              />
              <span aria-hidden className={cn(seen, render ? circled : numbered, on && filled)}>
                {render ? render(n, on) : n}
              </span>
            </label>
          );
        })}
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

const RATING = { star: StarIcon, heart: HeartIcon, thumb: ThumbsUpIcon };

export function Rating(p: QuestionProps<"rating">) {
  const Icon = RATING[p.question.icon ?? "star"];
  return (
    <Scale
      {...shared(p)}
      required={p.question.required}
      from={1}
      to={p.question.scale}
      itemLabel={(n) => `${n} of ${p.question.scale}`}
      render={(_, on) => (
        <Icon
          aria-hidden
          className={cn(
            "size-5 transition-transform group-hover/n:scale-110",
            // A filled thumb loses its line; its filled circle says enough.
            on && p.question.icon !== "thumb" && "fill-current",
          )}
        />
      )}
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
      ends={[p.question.startLabel ?? NPS_ENDS[0], p.question.endLabel ?? NPS_ENDS[1]]}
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
        <span>{numberText(q.min, q.unit)}</span>
        <output aria-live="polite" className="font-semibold text-foreground">
          {v === null ? "Not set" : numberText(v, q.unit)}
        </output>
        <span>{numberText(q.max, q.unit)}</span>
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

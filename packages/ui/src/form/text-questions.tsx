"use client";

import { groupedText, unitFirst } from "@papertwig/core/form-format";
import { PLACEHOLDERS } from "@papertwig/core/form-rules";
import { Input } from "@papertwig/ui/components/input";
import { Textarea } from "@papertwig/ui/components/textarea";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import { lineArea, lineInput } from "./stage";
import type { QuestionProps } from "./types";

const asText = (v: unknown) => (typeof v === "string" ? v : "");
const both = (...ids: (string | number | undefined)[]) =>
  ids.filter(Boolean).join(" ") || undefined;

/** How much of the owner's limit is used; nothing without one. */
function Count({ id, length, max }: { id: string; length: number; max: number | undefined }) {
  return max === undefined ? null : (
    <p
      id={id}
      className="mt-2 text-right text-sm text-muted-foreground tabular-nums centred:text-center"
    >
      {length} / {max}
      <span className="sr-only"> characters</span>
    </p>
  );
}

export function ShortText({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"short_text" | "email">) {
  const email = q.type === "email";
  const max = q.type === "short_text" ? q.maxLength : undefined;
  const countId = `${inputId}-count`;
  return (
    <>
      <Input
        id={inputId}
        type={email ? "email" : "text"}
        autoComplete={email ? "email" : "off"}
        inputMode={email ? "email" : undefined}
        maxLength={max}
        placeholder={q.placeholder ?? PLACEHOLDERS[q.type]}
        className={lineInput}
        value={asText(value)}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={both(describedBy, max && countId)}
        aria-invalid={invalid || undefined}
        aria-required={q.required || undefined}
      />
      <Count id={countId} length={asText(value).length} max={max} />
    </>
  );
}

export function LongText({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"long_text">) {
  const countId = `${inputId}-count`;
  return (
    <>
      <Textarea
        id={inputId}
        rows={1}
        maxLength={q.maxLength}
        placeholder={q.placeholder ?? PLACEHOLDERS.long_text}
        className={lineArea}
        value={asText(value)}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={both(describedBy, q.maxLength && countId)}
        aria-invalid={invalid || undefined}
        aria-required={q.required || undefined}
      />
      <Count id={countId} length={asText(value).length} max={q.maxLength} />
    </>
  );
}

/** The number typed, commas between thousands allowed; NaN when it is none. */
const asNumber = (t: string) =>
  Number(/^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(t) ? t.replaceAll(",", "") : t);

/**
 * Keeps what the visitor typed ("1." on the way to "1.5") and reports a number when the
 * text is one, else the text itself, which the checks refuse with "Enter a number." With a
 * unit, which sits beside it, thousands get their commas on leaving the box.
 */
export function NumberQuestion({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"number">) {
  const tidy = (v: unknown) =>
    typeof v === "number" && q.unit
      ? groupedText(v)
      : v === undefined || v === null
        ? ""
        : String(v);
  const [text, setText] = useState(() => tidy(value));
  const unitId = `${inputId}-unit`;
  const unit = q.unit ? (
    <span
      id={unitId}
      className="shrink-0 pb-2 text-[calc(1.25rem*var(--text-scale,1))] text-muted-foreground @xl:text-[calc(1.5rem*var(--text-scale,1))] boxed:pb-0"
    >
      {q.unit}
    </span>
  ) : null;
  const first = q.unit !== undefined && unitFirst(q.unit);
  const box = (
    <Input
      id={inputId}
      type="text"
      inputMode={q.integer ? "numeric" : "decimal"}
      autoComplete="off"
      placeholder={q.placeholder ?? PLACEHOLDERS.number}
      className={cn(lineInput, "max-w-60")}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const t = e.target.value.trim();
        const n = t === "" ? Number.NaN : asNumber(t);
        onChange(t === "" ? undefined : Number.isFinite(n) ? n : t);
      }}
      onBlur={() => typeof value === "number" && setText(tidy(value))}
      aria-describedby={both(describedBy, q.unit && unitId)}
      aria-invalid={invalid || undefined}
      aria-required={q.required || undefined}
    />
  );
  return unit ? (
    <div className="flex items-end gap-2 boxed:items-center centred:justify-center">
      {first ? unit : null}
      {box}
      {first ? null : unit}
    </div>
  ) : (
    box
  );
}

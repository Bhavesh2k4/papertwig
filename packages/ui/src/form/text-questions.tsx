"use client";

import { Input } from "@papertwig/ui/components/input";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useState } from "react";
import type { QuestionProps } from "./types";

const asText = (v: unknown) => (typeof v === "string" ? v : "");

export function ShortText({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"short_text" | "email">) {
  const email = q.type === "email";
  return (
    <Input
      id={inputId}
      type={email ? "email" : "text"}
      autoComplete={email ? "email" : "off"}
      inputMode={email ? "email" : undefined}
      maxLength={q.type === "short_text" ? q.maxLength : undefined}
      value={asText(value)}
      onChange={(e) => onChange(e.target.value)}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={q.required || undefined}
    />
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
  return (
    <Textarea
      id={inputId}
      rows={4}
      maxLength={q.maxLength}
      value={asText(value)}
      onChange={(e) => onChange(e.target.value)}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={q.required || undefined}
    />
  );
}

/**
 * Keeps what the visitor typed ("1." on the way to "1.5") and reports a number when the
 * text is one, else the text itself, which the checks refuse with "Enter a number."
 */
export function NumberQuestion({
  question: q,
  value,
  onChange,
  inputId,
  describedBy,
  invalid,
}: QuestionProps<"number">) {
  const [text, setText] = useState(() => (typeof value === "number" ? String(value) : ""));
  return (
    <Input
      id={inputId}
      type="text"
      inputMode={q.integer ? "numeric" : "decimal"}
      autoComplete="off"
      className="max-w-60"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const t = e.target.value.trim();
        const n = t === "" ? Number.NaN : Number(t);
        onChange(t === "" ? undefined : Number.isFinite(n) ? n : t);
      }}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={q.required || undefined}
    />
  );
}

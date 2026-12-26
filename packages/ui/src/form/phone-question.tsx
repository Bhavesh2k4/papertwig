"use client";

import PhoneInput from "./phone-input";
import type { QuestionProps } from "./types";

export default function PhoneQuestion({
  question: q,
  value,
  onChange,
  inputId,
  labelId,
  describedBy,
  invalid,
}: QuestionProps<"phone">) {
  return (
    <PhoneInput
      // The builder's own pick of a country shows at once.
      key={q.country}
      start={q.country}
      value={value}
      onChange={onChange}
      id={inputId}
      aria-labelledby={labelId}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-required={q.required || undefined}
    />
  );
}

"use client";

// Text edited in place in the builder's preview (builder refresh): looks like the text it
// stands for, with a visible edge on hover and focus. A textarea grows with its content.

import { cn } from "@papertwig/ui/lib/utils";

export function InlineText({
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
  className,
  id,
}: {
  /** Names the field for assistive technology; the text itself is its visible label. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  const shared = cn(
    "w-full rounded-md border border-transparent bg-transparent px-1 -mx-1 outline-none transition-colors placeholder:text-subtle-foreground hover:border-border focus-visible:border-input focus-visible:ring-3 focus-visible:ring-ring/20",
    className,
  );
  return multiline ? (
    <textarea
      id={id}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      rows={1}
      onChange={(e) => onChange(e.target.value)}
      className={cn(shared, "field-sizing-content resize-none")}
    />
  ) : (
    <input
      id={id}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={shared}
    />
  );
}

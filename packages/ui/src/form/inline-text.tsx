"use client";

// Text edited in place in the builder's preview (builder refresh): looks like the text it
// stands for, wraps where it wraps, and has a visible edge on hover and focus.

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
  /** Keeps line breaks. A title is one line of text, however many it wraps to. */
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}) {
  return (
    <textarea
      id={id}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      rows={1}
      // A title on one line gives up and down to the form (arrow-keys.ts).
      data-one-line={multiline ? undefined : ""}
      onKeyDown={(e) => {
        if (multiline) return;
        if (e.key === "Enter") e.preventDefault();
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          const line = Number.parseFloat(getComputedStyle(e.currentTarget).lineHeight);
          if (e.currentTarget.clientHeight >= line * 2) e.stopPropagation();
        }
      }}
      onChange={(e) =>
        onChange(multiline ? e.target.value : e.target.value.replace(/\s*\n\s*/g, " "))
      }
      className={cn(
        "field-sizing-content w-full resize-none rounded-md border border-transparent bg-transparent px-1 -mx-1 outline-none transition-colors placeholder:text-subtle-foreground hover:border-border focus-visible:border-input focus-visible:ring-3 focus-visible:ring-ring/20",
        className,
      )}
    />
  );
}

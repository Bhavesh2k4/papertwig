"use client";

import { cn } from "@papertwig/ui/lib/utils";
import type { ReactNode } from "react";
import { FOCUS } from "./wall-looks";

/** A few choices in a row, one pressed. `title` names one that shows only an icon. */
export function Segments<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; name: ReactNode; title?: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 flex rounded-sm border border-border bg-card p-0.5">
      <legend className="sr-only">{label}</legend>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          aria-label={o.title}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-7 flex-1 items-center justify-center rounded-[3px] px-3 text-xs whitespace-nowrap text-muted-foreground hover:text-foreground pointer-coarse:h-10",
            FOCUS,
            value === o.value && "bg-muted font-medium text-foreground",
          )}
        >
          {o.name}
        </button>
      ))}
    </fieldset>
  );
}

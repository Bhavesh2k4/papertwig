"use client";

import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

const arrow =
  "inline-flex size-8 items-center justify-center bg-foreground text-card outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-35 pointer-coarse:size-11";

/**
 * Back and next in the corner of a paged form (the "Arrows" display setting), two joined
 * dark squares (owner's builder mockups). They are the form's Back button, so they stay
 * in the tab order. The last page submits only from its main button.
 */
export function CornerArrows({
  atStart,
  last,
  disabled,
  onBack,
}: {
  atStart: boolean;
  last: boolean;
  disabled: boolean;
  onBack: () => void;
}) {
  return (
    <div className="flex gap-0.5">
      <button
        type="button"
        aria-label="Back"
        title="Back"
        disabled={atStart}
        onClick={onBack}
        className={`${arrow} rounded-l-md`}
      >
        <ChevronUpIcon aria-hidden className="size-4" strokeWidth={2.2} />
      </button>
      {/* A submit button: it checks the page like the main button does. */}
      <button
        type="submit"
        aria-label="Next"
        title="Next"
        disabled={disabled || last}
        className={`${arrow} rounded-r-md`}
      >
        <ChevronDownIcon aria-hidden className="size-4" strokeWidth={2.2} />
      </button>
    </div>
  );
}

"use client";

import { Button } from "@papertwig/ui/components/button";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";

/**
 * Previous and next page in the corner of a paged form (the "Arrows" display setting).
 * A pointer shortcut only: the main Back and Next buttons do the same, so the arrows are
 * left out of the tab order and hidden from assistive technology rather than announced
 * twice. The last page submits only from its main button.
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
    <div aria-hidden className="sticky bottom-4 flex gap-1 justify-self-end">
      <Button
        type="button"
        variant="outline"
        size="icon"
        tabIndex={-1}
        title="Previous page"
        disabled={atStart}
        onClick={onBack}
      >
        <ChevronUpIcon aria-hidden />
      </Button>
      {/* A submit button: it checks the page like the main button does. */}
      <Button
        type="submit"
        variant="outline"
        size="icon"
        tabIndex={-1}
        title="Next page"
        disabled={disabled || last}
      >
        <ChevronDownIcon aria-hidden />
      </Button>
    </div>
  );
}

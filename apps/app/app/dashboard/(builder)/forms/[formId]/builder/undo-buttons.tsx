"use client";

import { Button } from "@papertwig/ui/components/button";
import { Redo2Icon, Undo2Icon } from "lucide-react";
import { useEffect, useRef } from "react";

export type Way = "undo" | "redo";

/** A box people type in, which has its own undo in every browser. */
const TYPING =
  'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"])';

/** Undo and redo, and their keys: Ctrl or Cmd+Z, with Shift (or Ctrl+Y) to redo. */
export function UndoButtons({
  can,
  onStep,
}: {
  can: Record<Way, boolean>;
  onStep: (way: Way) => void;
}) {
  const go = useRef(onStep);
  useEffect(() => {
    go.current = onStep;
  }, [onStep]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const way = key === "z" ? (e.shiftKey ? "redo" : "undo") : key === "y" ? "redo" : null;
      if (!way || (e.target instanceof Element && e.target.closest(TYPING))) return;
      e.preventDefault();
      go.current(way);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="flex max-md:hidden">
      {(
        [
          ["undo", "Undo", Undo2Icon],
          ["redo", "Redo", Redo2Icon],
        ] as const
      ).map(([way, label, Icon]) => (
        <Button
          key={way}
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          title={label}
          disabled={!can[way]}
          focusableWhenDisabled
          className="text-muted-foreground"
          onClick={() => onStep(way)}
        >
          <Icon aria-hidden />
        </Button>
      ))}
    </div>
  );
}

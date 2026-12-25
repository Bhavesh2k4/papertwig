"use client";

// The rows single and multiple choice are made of (choice-questions.tsx).
import type { Question } from "@papertwig/core";
import { pickWords } from "@papertwig/core/form-format";
import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { Label } from "@papertwig/ui/components/label";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

/**
 * A whole row a visitor can tap: 48px on a phone, 44px on a wide stage (owner's builder
 * mockups; DESIGN.md asks 44px at least). The focus ring goes round the row.
 */
export const optionRow =
  "group/opt relative flex min-h-12 cursor-pointer items-center gap-2.5 rounded-lg border border-input/40 bg-muted/30 px-3 py-2 text-[calc(0.9375rem*var(--text-scale,1))] leading-snug font-normal transition-colors hover:bg-muted/70 has-checked:border-foreground has-checked:bg-muted/70 has-data-checked:border-foreground has-data-checked:bg-muted/70 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 @xl:min-h-11 @xl:text-[calc(1rem*var(--text-scale,1))]";

/** The real radio or checkbox: invisible, stretched over the whole row, so a tap anywhere hits it. */
export const cover = "absolute inset-0 m-0 size-full cursor-pointer rounded-lg opacity-0";

/** The letter box at the start of a choice row, filled ink when picked. */
export const keyBox =
  "inline-flex size-[22px] shrink-0 items-center justify-center rounded border border-input/60 bg-card text-xs font-semibold text-muted-foreground group-has-checked/opt:border-foreground group-has-checked/opt:bg-foreground group-has-checked/opt:text-card group-has-data-checked/opt:border-foreground group-has-data-checked/opt:bg-foreground group-has-data-checked/opt:text-card";

const pickedMark =
  "ml-auto hidden size-4 shrink-0 group-has-checked/opt:block group-has-data-checked/opt:block";

/** A, B, C… then numbers past Z. */
const keyOf = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));

/** Choices in one column: the phone's width, 360px on a wide stage. */
export const choiceList = "grid gap-2 @xl:max-w-[360px]";

/** "Pick 2 to 3", above the options. */
export function PickHint({ id, question }: { id: string; question: Question }) {
  const words = pickWords(question);
  return words ? (
    <p id={id} className="mb-3 text-sm text-muted-foreground centred:text-center">
      {words}
    </p>
  ) : null;
}

/** What a list with limits needs: its hint's id for screen readers, and whether it is full. */
export function useLimits(
  q: Question,
  picked: number,
  inputId: string,
  describedBy: string | undefined,
) {
  const hintId = `${inputId}-picks`;
  const max = "maxPicks" in q ? q.maxPicks : undefined;
  return {
    hintId,
    full: max !== undefined && picked >= max,
    describedBy: [describedBy, pickWords(q) && hintId].filter(Boolean).join(" ") || undefined,
  };
}

/** One row of a list of choices: its letter, its words and a tick when picked. */
export function ChoiceRow({
  index,
  control,
  faded,
  children,
}: {
  index: number;
  control: ReactNode;
  faded?: boolean;
  children: ReactNode;
}) {
  return (
    <Label data-letter className={cn(optionRow, faded && "cursor-not-allowed opacity-50")}>
      {control}
      <span aria-hidden className={keyBox}>
        {keyOf(index)}
      </span>
      {children}
      <CheckIcon aria-hidden className={pickedMark} strokeWidth={2.2} />
    </Label>
  );
}

/** "Other", with a box in the row to type in once it is picked. */
export function OtherRow({
  index,
  typed,
  onType,
  control,
  faded,
}: {
  index: number;
  /** Null until it is picked. */
  typed: string | null;
  onType: (typed: string) => void;
  control: (label: string) => ReactNode;
  faded?: boolean;
}) {
  const box = useRef<HTMLInputElement>(null);
  const was = useRef(typed !== null);
  // Picked by a tap or its letter, the box takes the focus. Going through the choices with the
  // arrow keys must be able to go on.
  const arrows = useRef(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      arrows.current = e.key.startsWith("Arrow");
    };
    const onPoint = () => {
      arrows.current = false;
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onPoint, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onPoint, true);
    };
  }, []);
  useEffect(() => {
    if (typed !== null && !was.current && !arrows.current) box.current?.focus();
    was.current = typed !== null;
  }, [typed]);
  return (
    <ChoiceRow index={index} control={control("Other")} faded={faded}>
      {typed === null ? (
        "Other"
      ) : (
        <input
          ref={box}
          aria-label="Other: your answer"
          placeholder="Type your answer"
          maxLength={FORM_LIMITS.optionChars}
          value={typed}
          onChange={(e) => onType(e.target.value)}
          className="relative z-1 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      )}
    </ChoiceRow>
  );
}

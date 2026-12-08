// Native radio buttons for the public form. Base UI's RadioGroup lost its tab stop when it
// mounted after the first page (steps and sections layouts): every radio had tabindex -1,
// so Tab skipped the question (DECISIONS, slice 3). Native radios sharing a name get Tab,
// arrow keys and Space from the browser, and work before the page's JavaScript runs.

import { cn } from "cn";

/** The round dot: ink centre in the tool colour ring when picked. */
export const radioDot =
  "size-5 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-input bg-card outline-none checked:border-foreground checked:bg-foreground checked:shadow-[inset_0_0_0_3px_var(--color-tool)] focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background aria-invalid:border-destructive";

export function Radio({
  name,
  value,
  picked,
  onPick,
  invalid,
  required,
  label,
  className,
}: {
  /** Shared by every radio of one question (or one matrix row). */
  name: string;
  value: string | number;
  picked: boolean;
  onPick: () => void;
  invalid: boolean;
  required: boolean;
  /** Only when the visible text is not inside the same <label>. */
  label?: string;
  className?: string;
}) {
  return (
    <input
      type="radio"
      name={name}
      value={value}
      checked={picked}
      onChange={onPick}
      required={required}
      aria-label={label}
      aria-invalid={invalid || undefined}
      className={cn(radioDot, className)}
    />
  );
}

import { cn } from "@papertwig/ui/lib/utils";

/** `closed`: published, but the account's locked responses stopped it (db locked.ts). */
export type FormState = "live" | "closed" | "draft";
export const FORM_STATES: Readonly<Record<FormState, string>> = {
  live: "Live",
  closed: "Closed",
  draft: "Draft",
};

export const formState = (published: boolean, stopped: boolean): FormState =>
  published ? (stopped ? "closed" : "live") : "draft";

// The form's state with a dot; the word carries the meaning, the dot is decoration.
export function StatusDot({ state }: { state: FormState }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[0.8125rem]",
        state === "draft" && "text-subtle-foreground",
      )}
    >
      <i
        aria-hidden
        className={cn(
          "inline-block size-[7px] rounded-full",
          { live: "bg-live", closed: "bg-destructive", draft: "bg-input" }[state],
        )}
      />
      {FORM_STATES[state]}
    </span>
  );
}

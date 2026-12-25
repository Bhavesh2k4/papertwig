import { cn } from "@papertwig/ui/lib/utils";

/**
 * `closed`: published, but takes no responses: switched off, past its closing time or full (db
 * closedForms), or the account has as many extra responses as its plan takes (extraResponses).
 */
export type FormState = "live" | "closed" | "draft";
export const FORM_STATES: Readonly<Record<FormState, string>> = {
  live: "Live",
  closed: "Closed",
  draft: "Draft",
};

export const formState = (published: boolean, closed: boolean): FormState =>
  published ? (closed ? "closed" : "live") : "draft";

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

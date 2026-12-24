import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, CircleAlertIcon, MailIcon } from "lucide-react";
import { HintLayer } from "./card-parts";

// The sign-in email field (owner's field states sheet): grey edge, a heavier ink edge on
// focus and a red one on an error, a green tick once the address looks right, read-only
// on a muted fill while the link sends. Every message sits in one slot under it.
export function EmailField({
  email,
  error,
  valid,
  busy,
  suggestion,
  hint,
  inputRef,
  fieldRef,
  onChange,
  onBlur,
  onPickSuggestion,
}: {
  email: string;
  error: string | null;
  valid: boolean;
  busy: boolean;
  suggestion: string | null;
  hint: "helper" | "error" | "suggest";
  inputRef: React.Ref<HTMLInputElement>;
  fieldRef: React.Ref<HTMLDivElement>;
  onChange: (value: string) => void;
  onBlur: () => void;
  onPickSuggestion: () => void;
}) {
  return (
    <>
      <label htmlFor="email" className="mb-2 block text-sm font-semibold">
        Email
      </label>
      <div
        ref={fieldRef}
        className={cn(
          "group relative h-12 rounded-sm border border-input bg-card short:h-11.5 transition-[border-color,box-shadow,background-color] duration-200 ease-soft hover:border-foreground/70 focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground",
          error &&
            "border-destructive ring-1 ring-destructive hover:border-destructive focus-within:border-destructive focus-within:ring-destructive",
          busy && "border-border bg-muted hover:border-border",
        )}
      >
        <MailIcon
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-subtle-foreground transition-colors group-focus-within:text-foreground",
            error && "text-destructive group-focus-within:text-destructive",
          )}
        />
        <input
          ref={inputRef}
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          required
          maxLength={254}
          placeholder="papertwig@gmail.com"
          value={email}
          readOnly={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby="email-hint"
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          className="size-full rounded-sm bg-transparent pr-11 pl-[46px] text-base text-foreground outline-none placeholder:text-muted-foreground read-only:text-muted-foreground"
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1/2 right-3.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-full bg-success text-primary-foreground transition-[opacity,scale] duration-500 ease-spring",
            valid && !error && !suggestion ? "scale-100 opacity-100" : "scale-40 opacity-0",
          )}
        >
          <CheckIcon className="size-2.5" strokeWidth={3.5} />
        </span>
      </div>

      <div
        id="email-hint"
        aria-live="polite"
        className="mt-1.5 grid min-h-5 text-[0.84375rem] leading-5 font-medium"
      >
        <HintLayer on={hint === "error"} className="text-destructive">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </HintLayer>
        <HintLayer on={hint === "suggest"} className="text-muted-foreground">
          <span>
            Did you mean{" "}
            <button
              type="button"
              tabIndex={hint === "suggest" ? 0 : -1}
              onClick={onPickSuggestion}
              className="cursor-pointer rounded-sm font-semibold text-foreground underline decoration-foreground/30 underline-offset-3 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {suggestion}
            </button>
            ?
          </span>
        </HintLayer>
      </div>
    </>
  );
}

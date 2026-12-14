"use client";

import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, LoaderCircleIcon } from "lucide-react";

export type Phase = "form" | "sending" | "done" | "sent";

// One entrance when the page opens (no loops; off for reduced motion, theme.css).
export function Rise({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <div className="animate-rise" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

// The message line under the field: every message in one fixed spot, so nothing below moves.
export function HintLayer({
  on,
  className,
  children,
}: {
  on: boolean;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-on={on ? "" : undefined}
      className={cn(
        "col-start-1 row-start-1 flex items-start gap-1.5",
        on
          ? "visible transition-[opacity,translate] duration-500 ease-spring"
          : "invisible -translate-y-1 opacity-0 transition-[opacity,translate,visibility] duration-300 ease-soft",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PrimaryButton({ phase, ready }: { phase: Phase; ready: boolean }) {
  const busy = phase === "sending";
  const done = phase === "done";
  const layer =
    "absolute inset-0 flex items-center justify-center gap-2.5 transition-[opacity,translate] duration-450 ease-spring";
  return (
    <button
      type="submit"
      aria-busy={busy}
      aria-disabled={busy || done}
      className={cn(
        "group relative mt-4 block h-[52px] w-full cursor-pointer overflow-hidden rounded-xl bg-primary text-base font-semibold text-primary-foreground shadow-auth-button transition-[background-color,scale,translate] duration-300 ease-spring outline-none hover:bg-primary/88 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-ring active:translate-y-px active:scale-[0.99]",
        busy && "cursor-progress bg-primary/88",
        done && "cursor-default bg-success shadow-auth-success hover:bg-success",
      )}
    >
      <span
        aria-hidden={busy || done}
        className={cn(layer, (busy || done) && "-translate-y-2.5 opacity-0")}
      >
        Email me a sign-in link
      </span>
      <span
        aria-hidden
        className={cn(
          "absolute top-1/2 right-3 flex h-6 min-w-7 -translate-y-1/2 items-center justify-center rounded-md border border-primary-foreground/20 bg-primary-foreground/12 px-1.5 text-xs font-semibold transition-[opacity,scale] duration-500 ease-spring",
          ready ? "scale-100 opacity-100" : "scale-60 opacity-0",
        )}
      >
        ↵
      </span>
      <span
        aria-hidden={!busy}
        className={cn(
          layer,
          !busy && (done ? "-translate-y-2.5 opacity-0" : "translate-y-2.5 opacity-0"),
        )}
      >
        <LoaderCircleIcon aria-hidden className={cn("size-[18px]", busy && "animate-spin")} />
        Sending link…
      </span>
      <span aria-hidden={!done} className={cn(layer, !done && "translate-y-2.5 opacity-0")}>
        <CheckIcon aria-hidden className="size-[18px]" strokeWidth={2.6} />
        Link sent
      </span>
    </button>
  );
}

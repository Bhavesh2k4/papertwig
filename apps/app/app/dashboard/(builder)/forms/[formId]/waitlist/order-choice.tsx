"use client";

import { WAITLIST_ORDERS, type WaitlistOrder } from "@papertwig/core/waitlist-position";
import { cn } from "@papertwig/ui/lib/utils";
import { useOptimistic, useState, useTransition } from "react";
import { setOrderAction } from "./actions";

const LABELS: Readonly<Record<WaitlistOrder, string>> = {
  friends: "Most friends",
  joined: "First come",
};

// Who gets in first (owner, 2026-12-25). Saved as soon as it is picked; the places follow.
export function OrderChoice({ formId, order }: { formId: string; order: WaitlistOrder }) {
  const [shown, setShown] = useOptimistic(order);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const pick = (next: WaitlistOrder) =>
    start(async () => {
      setShown(next);
      setMessage("");
      const result = await setOrderAction({ formId, order: next }).catch(() => null);
      if (!result?.ok) setMessage(result?.message ?? "That could not be saved. Try again.");
    });
  return (
    <div className="grid gap-1.5">
      <fieldset className="m-0 flex min-w-0 rounded-sm border border-border bg-card p-0.5">
        <legend className="sr-only">Who gets in first</legend>
        {WAITLIST_ORDERS.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={o === shown}
            disabled={pending}
            onClick={() => pick(o)}
            className={cn(
              "h-7 rounded-[3px] px-2.5 text-left text-[0.8125rem] whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
              o === shown && "bg-accent font-medium text-foreground",
            )}
          >
            {LABELS[o]}
          </button>
        ))}
      </fieldset>
      {message ? (
        <p role="alert" className="text-xs font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { Button } from "@papertwig/ui/components/button";
import { useActionState, useEffect } from "react";
import { openPortalAction } from "./actions";
import { IDLE } from "./billing-state";

// Opens the payment provider's customer portal: cards, invoices, cancelling. Shown once the
// workspace has a billing account (made at its first checkout).
export function ManageBilling() {
  const [state, action, pending] = useActionState(openPortalAction, IDLE);
  // The action checked that this is Dodo's portal page.
  useEffect(() => {
    if (state.status === "go") window.location.assign(state.url);
  }, [state]);
  const going = pending || state.status === "go";
  return (
    <form action={action} className="grid justify-items-end gap-1.5">
      <Button type="submit" size="sm" variant="outline" disabled={going}>
        {going ? "Opening…" : "Manage billing"}
      </Button>
      {state.status === "error" ? (
        <p role="alert" className="max-w-64 text-right text-[0.8125rem] text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

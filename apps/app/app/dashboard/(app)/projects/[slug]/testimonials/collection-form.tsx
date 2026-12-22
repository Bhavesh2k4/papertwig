"use client";

import { Button } from "@papertwig/ui/components/button";
import { useActionState } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import { setCollectionAction } from "./actions";

// Turns the project's testimonial collection form on or off (Phase 8 slice 1).
export function CollectionSwitch({
  projectId,
  open,
  label,
  variant = "default",
}: {
  projectId: string;
  /** What pressing it sets. */
  open: boolean;
  label: string;
  variant?: "default" | "outline";
}) {
  const [state, action, pending] = useActionState(setCollectionAction, initialState);
  return (
    <form action={action} className="grid justify-items-start gap-2">
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="open" value={open ? "on" : "off"} />
      <Button type="submit" variant={variant} disabled={pending} aria-busy={pending}>
        {pending ? "Saving…" : label}
      </Button>
    </form>
  );
}

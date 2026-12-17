"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { FormError } from "../../../form-error";
import { previewExtraDomainsAction, setExtraDomainsAction } from "./actions";
import { type ExtrasPreviewState, MANAGE_IDLE, type ManageState } from "./billing-state";

// Extra custom domains on Pro (Phase 6 slice 6): pick how many, then Save shows what the
// change costs, or when it applies, before anything changes (owner, 2026-12-17).

const count = (n: number) => `${n} extra ${n === 1 ? "domain" : "domains"}`;

function Done({ state }: { state: ManageState }) {
  return (
    <>
      <p role="status" className="text-sm">
        {state.status === "done" ? state.message : null}
      </p>
      <DialogFooter>
        <DialogClose render={<Button />}>Done</DialogClose>
      </DialogFooter>
    </>
  );
}

function Explained({ preview }: { preview: ExtrasPreviewState | null }) {
  if (preview === null) return <p className="text-muted-foreground">Checking the price…</p>;
  switch (preview.status) {
    case "free":
      return (
        <p>
          {preview.more} more, free until your renewal on {preview.until}, then {preview.price} each
          with your plan. Nothing is charged now.
        </p>
      );
    case "now":
      return (
        <p>
          You pay <strong className="tabular-nums">{preview.amount}</strong> now for the rest of
          this year, then {preview.price} each with your plan. They count once the payment goes
          through.
        </p>
      );
    case "fewer":
      return (
        <p>
          {preview.fewer} fewer from your renewal
          {preview.at ? ` on ${preview.at}` : ""}; until then every one keeps working. Nothing is
          charged. If you then have more custom domains than your plan allows, the newest are
          paused. Nothing is deleted, and you can reconnect them later.
        </p>
      );
    case "keep":
      return (
        <p>You keep all {count(preview.count)}, and the drop set for your renewal is cancelled.</p>
      );
    case "error":
      return null;
  }
}

function confirmLabel(preview: ExtrasPreviewState | null, pending: boolean): string | null {
  if (pending) return "Saving…";
  switch (preview?.status) {
    case "free":
      return "Add domains";
    case "now":
      return `Pay ${preview.amount} and add`;
    case "fewer":
      return "Remove at renewal";
    case "keep":
      return "Keep them";
    default:
      return null;
  }
}

function ChangeForm({ target }: { target: number }) {
  const [preview, setPreview] = useState<ExtrasPreviewState | null>(null);
  const [state, action, pending] = useActionState(setExtraDomainsAction, MANAGE_IDLE);
  useEffect(() => {
    let live = true;
    previewExtraDomainsAction(target)
      .then((result) => {
        if (live) setPreview(result);
      })
      .catch(() => {
        if (live) setPreview({ status: "error", message: "Couldn’t check the price. Try again." });
      });
    return () => {
      live = false;
    };
  }, [target]);

  if (state.status === "done") return <Done state={state} />;
  const error =
    state.status === "error"
      ? state.message
      : preview?.status === "error"
        ? preview.message
        : undefined;
  const label = confirmLabel(preview, pending);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="extras" value={target} />
      <div aria-live="polite" className="text-sm">
        <Explained preview={preview} />
      </div>
      <FormError message={error} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        {label ? (
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {label}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

/**
 * A counter from `start` (the number at the renewal) between 0 and `max`; Save opens the
 * dialog for the change. The page remounts it after a change (its key is the new start).
 */
export function ExtraDomains({ start, max }: { start: number; max: number }) {
  const [target, setTarget] = useState(start);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <fieldset className="flex items-center gap-1">
        <legend className="sr-only">Extra custom domains</legend>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="One fewer"
          disabled={target <= 0}
          onClick={() => setTarget((n) => Math.max(0, n - 1))}
        >
          <MinusIcon aria-hidden />
        </Button>
        <span aria-live="polite" className="min-w-8 text-center tabular-nums">
          {target}
        </span>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="One more"
          disabled={target >= max}
          onClick={() => setTarget((n) => Math.min(max, n + 1))}
        >
          <PlusIcon aria-hidden />
        </Button>
      </fieldset>
      <Dialog open={open} onOpenChange={setOpen}>
        <Button size="sm" disabled={target === start} onClick={() => setOpen(true)}>
          Save
        </Button>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change to {count(target)}?</DialogTitle>
            <DialogDescription>
              Payments are processed by Dodo Payments, our merchant of record.
            </DialogDescription>
          </DialogHeader>
          {open ? <ChangeForm target={target} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

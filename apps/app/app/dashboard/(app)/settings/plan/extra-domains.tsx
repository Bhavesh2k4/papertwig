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
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { useActionState, useEffect, useState } from "react";
import { FormError } from "../../../form-error";
import { addExtraDomainAction, previewExtraDomainAction, removeExtraDomainAction } from "./actions";
import { type ExtrasPreviewState, MANAGE_IDLE, type ManageState } from "./billing-state";

// Extra custom domains on Pro (Phase 6 slice 6): Add one shows what it costs before
// anything changes; Remove one says it waits for the renewal.

function Done({ state }: { state: ManageState }) {
  return (
    <>
      <p role="status">{state.status === "done" ? state.message : null}</p>
      <DialogFooter>
        <DialogClose render={<Button />}>Done</DialogClose>
      </DialogFooter>
    </>
  );
}

function AddForm() {
  const [preview, setPreview] = useState<ExtrasPreviewState | null>(null);
  const [state, action, pending] = useActionState(addExtraDomainAction, MANAGE_IDLE);
  useEffect(() => {
    let live = true;
    previewExtraDomainAction()
      .then((result) => {
        if (live) setPreview(result);
      })
      .catch(() => {
        if (live) setPreview({ status: "error", message: "Couldn’t check the price. Try again." });
      });
    return () => {
      live = false;
    };
  }, []);

  if (state.status === "done") return <Done state={state} />;
  const error =
    state.status === "error"
      ? state.message
      : preview?.status === "error"
        ? preview.message
        : undefined;
  return (
    <form action={action} className="grid gap-4">
      <div aria-live="polite" className="text-sm">
        {preview === null ? (
          <p className="text-muted-foreground">Checking the price…</p>
        ) : preview.status === "free" ? (
          <p>
            It’s free until your renewal on {preview.until}, then {preview.price} with your plan.
            Nothing is charged now.
          </p>
        ) : preview.status === "now" ? (
          <p>
            You pay <strong className="tabular-nums">{preview.amount}</strong> now for the rest of
            this year, then {preview.price} with your plan. The domain counts once the payment goes
            through.
          </p>
        ) : null}
      </div>
      <FormError message={error} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        {preview?.status === "free" || preview?.status === "now" ? (
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending
              ? "Adding…"
              : preview.status === "now"
                ? `Pay ${preview.amount} and add`
                : "Add domain"}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

function RemoveForm({ renewal }: { renewal: string }) {
  const [state, action, pending] = useActionState(removeExtraDomainAction, MANAGE_IDLE);
  if (state.status === "done") return <Done state={state} />;
  return (
    <form action={action} className="grid gap-4">
      <p className="text-sm">
        You stop paying for it from your renewal on {renewal}; until then it keeps working. If you
        then have more custom domains than your plan allows, the newest are paused. Nothing is
        deleted, and you can reconnect them later.
      </p>
      <FormError message={state.status === "error" ? state.message : undefined} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Removing…" : "Remove at renewal"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function ExtrasDialog({
  label,
  title,
  children,
}: {
  label: string;
  title: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>{label}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Payments are processed by Dodo Payments, our merchant of record.
          </DialogDescription>
        </DialogHeader>
        {open ? children : null}
      </DialogContent>
    </Dialog>
  );
}

/** Add one (its dialog says the price, or why not); Remove one while any are left. */
export function ExtraDomains({ canRemove, renewal }: { canRemove: boolean; renewal: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {canRemove ? (
        <ExtrasDialog label="Remove one" title="Remove an extra domain?">
          <RemoveForm renewal={renewal} />
        </ExtrasDialog>
      ) : null}
      <ExtrasDialog label="Add one" title="Add an extra custom domain?">
        <AddForm />
      </ExtrasDialog>
    </div>
  );
}

"use client";

import type { PlanChoice } from "@papertwig/core/billing";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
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
import type { Notice } from "@/lib/billing/notice.ts";
import { choiceName } from "@/lib/plan-compare.ts";
import { FormError } from "../../../form-error";
import { keepAction, previewSwitchAction, switchPlanAction } from "./actions";
import { MANAGE_IDLE, type PreviewState } from "./billing-state";

// A subscriber's side of the Plan page (Phase 6 slice 4): what is set to happen to their
// subscription, with Keep where it can be undone, and the switch dialog that says what a
// switch costs, or when it applies, before anything changes.

/**
 * Always rendered, so the message after Keep stays once the page refreshes without the
 * notice.
 */
export function SubscriptionNotice({
  notice,
  canKeep,
}: {
  notice: Notice | null;
  /** Billing is on, so Keep can reach the provider. */
  canKeep: boolean;
}) {
  const [state, action, pending] = useActionState(keepAction, MANAGE_IDLE);
  if (state.status === "done") {
    return (
      <Alert role="status">
        <AlertDescription>{state.message}</AlertDescription>
      </Alert>
    );
  }
  if (!notice) return null;
  const { urgent, keep } = notice;
  return (
    <Alert role={urgent ? "alert" : "status"} variant={urgent ? "destructive" : "default"}>
      <AlertDescription className="grid gap-3">
        <p>{notice.text}</p>
        {canKeep && keep ? (
          <form action={action} className="grid justify-items-start gap-1.5">
            <input type="hidden" name="keep" value={keep.kind} />
            <Button type="submit" size="sm" variant="outline" disabled={pending}>
              {pending ? "Saving…" : `Keep ${keep.plan}`}
            </Button>
            <FormError message={state.status === "error" ? state.message : undefined} />
          </form>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

function SwitchForm({ current, target }: { current: string; target: PlanChoice }) {
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [state, action, pending] = useActionState(switchPlanAction, MANAGE_IDLE);
  useEffect(() => {
    let live = true;
    previewSwitchAction(target.plan, target.interval)
      .then((result) => {
        if (live) setPreview(result);
      })
      .catch(() => {
        if (live) setPreview({ status: "error", message: "Couldn’t check the price. Try again." });
      });
    return () => {
      live = false;
    };
  }, [target.plan, target.interval]);

  if (state.status === "done") {
    return (
      <>
        <p role="status">{state.message}</p>
        <DialogFooter>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </>
    );
  }
  const name = choiceName(target);
  const error =
    state.status === "error"
      ? state.message
      : preview?.status === "error"
        ? preview.message
        : undefined;
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="plan" value={target.plan} />
      <input type="hidden" name="interval" value={target.interval} />
      <div aria-live="polite" className="text-sm">
        {preview === null ? (
          <p className="text-muted-foreground">Checking the price…</p>
        ) : preview.status === "now" ? (
          <p>
            You pay <strong className="tabular-nums">{preview.amount}</strong> now: {name} for the
            rest of this billing period, less what’s left of {current}. The switch happens once the
            payment goes through.
          </p>
        ) : preview.status === "period_end" ? (
          <p>
            You keep {current} until {preview.at}. Then your plan moves to {name}, charged at its
            price. Nothing is charged now.
          </p>
        ) : null}
      </div>
      <FormError message={error} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        {preview?.status === "now" || preview?.status === "period_end" ? (
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending
              ? "Switching…"
              : preview.status === "now"
                ? `Pay ${preview.amount} and switch`
                : `Switch on ${preview.at}`}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}

/** Switch to another plan or interval, confirmed in a dialog that shows the price first. */
export function SwitchDialog({
  label,
  current,
  target,
  disabled,
}: {
  label: string;
  /** The current plan's name for the dialog's text ("Starter, billed monthly"). */
  current: string;
  target: PlanChoice;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button disabled={disabled} />}>{label}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Switch to {choiceName(target)}?</DialogTitle>
          <DialogDescription>
            Payments are processed by Dodo Payments, our merchant of record.
          </DialogDescription>
        </DialogHeader>
        {open ? <SwitchForm current={current} target={target} /> : null}
      </DialogContent>
    </Dialog>
  );
}

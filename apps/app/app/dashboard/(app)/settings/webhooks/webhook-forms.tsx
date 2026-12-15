"use client";

import { WEBHOOK_URL_MAX } from "@papertwig/core/webhook-rules";
import { Alert, AlertDescription, AlertTitle } from "@papertwig/ui/components/alert";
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
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useActionState, useState } from "react";
import { CopyButton } from "../../../copy-button";
import { FormError } from "../../../form-error";
import { rowClass } from "../rows";
import {
  createWebhookAction,
  deleteWebhookAction,
  replayDeliveryAction,
  rotateWebhookAction,
  setWebhookActiveAction,
} from "./actions";
import { initialWebhookState } from "./webhook-state";

/** A new secret, shown once with a copy button. */
function SecretNotice({ secret }: { secret: string }) {
  return (
    <Alert variant="tool">
      <AlertTitle>Signing secret</AlertTitle>
      <AlertDescription className="grid gap-2">
        <span className="flex min-w-0 items-center gap-1">
          <code className="min-w-0 break-all font-mono text-xs" data-testid="webhook-secret">
            {secret}
          </code>
          <CopyButton value={secret} label="Copy signing secret" />
        </span>
        <span>Copy it now. It is not shown again; you can make a new one at any time.</span>
      </AlertDescription>
    </Alert>
  );
}

/**
 * Stays mounted once the plan's webhooks are all in use (`full`), so the secret of the one
 * just added still shows: adding the last one re-renders the page as full.
 */
export function AddWebhookForm({ full }: { full: boolean }) {
  const [state, action, pending] = useActionState(createWebhookAction, initialWebhookState);
  const error = state.urlError;
  const secret = state.status === "done" ? state.secret : undefined;
  if (full && !secret) return null;
  return (
    <div className={rowClass}>
      <div className="grid w-full gap-4 py-1.5">
        {full ? null : (
          <form action={action} className="grid gap-3">
            <FormError message={state.message} />
            <div className="grid gap-2">
              <Label htmlFor="webhook-url">Endpoint URL</Label>
              <div className="flex flex-wrap gap-3">
                <Input
                  id="webhook-url"
                  name="url"
                  type="url"
                  inputMode="url"
                  required
                  maxLength={WEBHOOK_URL_MAX}
                  placeholder="https://example.com/hooks/papertwig"
                  autoComplete="off"
                  defaultValue={state.status === "error" ? state.url : ""}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={
                    error ? "webhook-url-hint webhook-url-error" : "webhook-url-hint"
                  }
                  className="min-w-0 flex-[1_1_320px]"
                />
                <Button
                  type="submit"
                  disabled={pending}
                  aria-busy={pending}
                  className="max-sm:w-full"
                >
                  {pending ? "Adding…" : "Add webhook"}
                </Button>
              </div>
              <p id="webhook-url-hint" className="text-xs text-muted-foreground">
                https only, on the standard port, on the public internet.
              </p>
              {error ? (
                <p id="webhook-url-error" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          </form>
        )}
        {secret ? <SecretNotice secret={secret} /> : null}
      </div>
    </div>
  );
}

function ToggleForm({ id, active }: { id: string; active: boolean }) {
  const [state, action, pending] = useActionState(setWebhookActiveAction, initialWebhookState);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <Button type="submit" variant="outline" size="sm" disabled={pending} aria-busy={pending}>
        {active ? "Turn off" : "Turn on"}
      </Button>
      {state.message ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

// Mounted only while the dialog is open, so each opening starts from the question.
function RotateForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(rotateWebhookAction, initialWebhookState);
  if (state.status === "done" && state.secret) {
    return (
      <>
        <SecretNotice secret={state.secret} />
        <DialogFooter>
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </>
    );
  }
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Making…" : "Make new secret"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function RotateDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>New secret</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Make a new signing secret?</DialogTitle>
          <DialogDescription>
            The old secret stops working at once, so update your server straight after.
          </DialogDescription>
        </DialogHeader>
        {open ? <RotateForm id={id} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteWebhookAction, initialWebhookState);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5"
          />
        }
      >
        Delete
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this webhook?</DialogTitle>
          <DialogDescription>
            Nothing more is sent to it, and its delivery log goes too. Responses stay.
          </DialogDescription>
        </DialogHeader>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="id" value={id} />
          <FormError message={state.message} />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
              {pending ? "Deleting…" : "Delete webhook"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EndpointActions({ id, active }: { id: string; active: boolean }) {
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ToggleForm id={id} active={active} />
      <RotateDialog id={id} />
      <DeleteDialog id={id} />
    </div>
  );
}

export function ReplayButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(replayDeliveryAction, initialWebhookState);
  return (
    <form action={action} className="grid justify-items-start gap-1 sm:justify-items-end">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="sm" disabled={pending} aria-busy={pending}>
        {pending ? "Queuing…" : "Send again"}
      </Button>
      <span role="status" className="text-xs text-muted-foreground">
        {state.status === "done" ? "Queued" : ""}
      </span>
      {state.message ? (
        <span role="alert" className="text-xs text-destructive">
          {state.message}
        </span>
      ) : null}
    </form>
  );
}

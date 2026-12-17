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
import { Input } from "@papertwig/ui/components/input";
import { useActionState, useEffect, useRef, useState } from "react";
import { FormError } from "../../../form-error";
import { initialState } from "../../../form-state";
import {
  cancelInviteAction,
  inviteAction,
  leaveWorkspaceAction,
  removePersonAction,
  resendInviteAction,
} from "./actions";

const danger =
  "border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5";

function RemoveForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(removePersonAction, initialState);
  useEffect(() => {
    if (state.status === "done") onDone();
  }, [state, onDone]);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Removing…" : "Remove"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The owner removes one member, after a confirm. */
export function RemovePerson({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className={danger} />}>
        Remove<span className="sr-only"> {name}</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {name}?</DialogTitle>
          <DialogDescription>
            They lose access to this workspace at once. What they made stays. Their own account and
            workspaces are not touched.
          </DialogDescription>
        </DialogHeader>
        {open ? <RemoveForm id={id} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LeaveForm() {
  const [state, action, pending] = useActionState(leaveWorkspaceAction, initialState);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Leaving…" : "Leave workspace"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A member leaves, after a confirm. */
export function LeaveWorkspace({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" className={danger} />}>
        Leave<span className="sr-only"> workspace</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Leave {name}?</DialogTitle>
          <DialogDescription>
            You lose access to it at once. What you made stays with the workspace. To come back, the
            owner has to invite you again.
          </DialogDescription>
        </DialogHeader>
        {open ? <LeaveForm /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** The owner's invite box: one address, sent at once. Cleared after a send. */
export function InviteForm() {
  const [state, action, pending] = useActionState(inviteAction, initialState);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "done") form.current?.reset();
  }, [state]);
  const error = state.fields?.name;
  return (
    <form ref={form} action={action} className="grid w-full gap-1.5 sm:w-auto">
      <FormError message={state.message} />
      <div className="flex gap-2">
        <Input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="off"
          placeholder="name@example.com"
          aria-label="Email to invite"
          defaultValue={state.status === "error" ? state.values?.name : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "invite-error" : undefined}
          className="min-w-0 flex-1 sm:w-64 sm:flex-none"
        />
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Sending…" : "Invite"}
        </Button>
      </div>
      {error ? (
        <p id="invite-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {state.status === "done" ? (
        <p role="status" className="text-sm text-success">
          Invite sent.
        </p>
      ) : null}
    </form>
  );
}

/** Resend and Cancel for one waiting invite; each says what went wrong in place. */
export function InviteActions({ id, email }: { id: string; email: string }) {
  const [resent, resend, resending] = useActionState(resendInviteAction, initialState);
  const [cancelled, cancel, cancelling] = useActionState(cancelInviteAction, initialState);
  const message = resent.status === "error" ? resent.message : cancelled.message;
  return (
    <div className="grid justify-items-end gap-1.5">
      <div className="flex gap-2">
        <form action={resend}>
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={resending}
            aria-busy={resending}
          >
            {resent.status === "done" ? "Sent" : "Resend"}
            <span className="sr-only"> invite to {email}</span>
          </Button>
        </form>
        <form action={cancel}>
          <input type="hidden" name="id" value={id} />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className={danger}
            disabled={cancelling}
            aria-busy={cancelling}
          >
            Cancel<span className="sr-only"> invite to {email}</span>
          </Button>
        </form>
      </div>
      {message ? <p className="max-w-72 text-right text-xs text-destructive">{message}</p> : null}
    </div>
  );
}

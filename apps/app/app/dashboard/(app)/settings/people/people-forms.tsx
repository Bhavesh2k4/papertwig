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
import { initialState } from "../../../form-state";
import { leaveWorkspaceAction, removePersonAction } from "./actions";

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

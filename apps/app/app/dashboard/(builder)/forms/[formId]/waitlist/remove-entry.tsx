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
import { useActionState } from "react";
import { FormError } from "../../../../form-error";
import { removeEntryAction } from "./actions";
import { initialRemoveEntryState } from "./state";

// Remove one person from the waitlist, after a confirmation. Done, the action returns to
// the same page of the list, which says so; an error stays in the dialog.
export function RemoveEntry({
  formId,
  entryId,
  email,
  after,
}: {
  formId: string;
  entryId: string;
  email: string;
  /** The page of the list to return to. */
  after: number | undefined;
}) {
  const [state, action, pending] = useActionState(removeEntryAction, initialRemoveEntryState);
  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="ghost" size="sm" aria-label={`Remove ${email}`} />}
      >
        Remove
      </DialogTrigger>
      <DialogContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="formId" value={formId} />
          <input type="hidden" name="entryId" value={entryId} />
          {after !== undefined ? <input type="hidden" name="after" value={after} /> : null}
          <DialogHeader>
            <DialogTitle className="break-all">Remove {email}?</DialogTitle>
            <DialogDescription>
              Their response and their place are deleted and their status link stops working. People
              who joined through their link stay on the list. They can join again with the same
              email. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {state.status === "error" ? <FormError message={state.message} /> : null}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
              {pending ? "Removing…" : "Remove"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

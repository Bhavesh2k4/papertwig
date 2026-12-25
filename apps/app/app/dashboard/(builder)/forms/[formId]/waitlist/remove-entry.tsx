"use client";

import type { Friends } from "@papertwig/db/waitlist-owner";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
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
import { useActionState, useId } from "react";
import { FormError } from "../../../../form-error";
import { removeEntryAction } from "./actions";
import { initialRemoveEntryState } from "./state";

/** Friends named in the dialog; the rest are a number. */
const NAMED = 5;

// Remove one person from the waitlist, after a confirmation. Done, the action returns to
// the same page of the list, which says so; an error stays in the dialog.
export function RemoveEntry({
  formId,
  entryId,
  email,
  friends,
  page,
  q,
}: {
  formId: string;
  entryId: string;
  email: string;
  /** Who joined through their link. */
  friends: Pick<Friends, "invited" | "friends" | "lastSeq">;
  /** The page of the list to return to. */
  page: number;
  q: string;
}) {
  const [state, action, pending] = useActionState(removeEntryAction, initialRemoveEntryState);
  const tick = useId();
  return (
    <Dialog>
      <DialogTrigger
        render={<Button type="button" variant="outline" size="sm" aria-label={`Remove ${email}`} />}
      >
        Remove
      </DialogTrigger>
      <DialogContent>
        <form action={action} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
          <input type="hidden" name="formId" value={formId} />
          <input type="hidden" name="entryId" value={entryId} />
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <input type="hidden" name="page" value={page} />
          <DialogHeader>
            <DialogTitle className="break-all">Remove {email}?</DialogTitle>
            <DialogDescription>
              Deletes their response and place for good. They can join again, at the back.
            </DialogDescription>
          </DialogHeader>
          {friends.invited > 0 ? (
            <label
              htmlFor={tick}
              className="flex cursor-pointer items-start gap-3 rounded-sm border border-border p-3.5 text-sm"
            >
              <Checkbox
                id={tick}
                name="friendsUpTo"
                value={String(friends.lastSeq)}
                className="mt-px"
              />
              <span className="grid min-w-0 gap-1">
                <span className="font-medium">
                  Also remove{" "}
                  {friends.invited === 1
                    ? "the friend they invited"
                    : `the ${friends.invited} friends they invited`}
                </span>
                <span className="text-[0.8125rem] wrap-anywhere text-muted-foreground">
                  {friends.friends
                    .slice(0, NAMED)
                    .map((f) => f.email)
                    .join(", ")}
                  {friends.invited > NAMED ? ` and ${friends.invited - NAMED} more` : ""}
                </span>
              </span>
            </label>
          ) : null}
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

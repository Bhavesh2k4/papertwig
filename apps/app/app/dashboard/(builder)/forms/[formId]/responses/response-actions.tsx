"use client";

import type { InboxView } from "@papertwig/core/inbox";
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
import { FormError } from "../../../../form-error";
import { responsesAction } from "./actions";
import { initialResponsesState } from "./state";

// The buttons for responses in one view: Move to Spam (Inbox) or Not spam (Spam), and
// Delete after a confirmation. On the table the row checkboxes join this form through
// their `form` attribute (`formName`); on the detail page `ids` holds the one response and
// `back` says which list to return to if it leaves.
export function ResponseActions({
  formName,
  formId,
  view,
  ids,
  back,
  canDelete,
}: {
  formName: string;
  formId: string;
  view: InboxView;
  ids?: string[];
  back?: InboxView;
  /** Deleting is the owner's (core canManageWorkspace); the action checks again. */
  canDelete: boolean;
}) {
  const [state, action, pending] = useActionState(responsesAction, initialResponsesState);
  const [open, setOpen] = useState(false);
  const one = ids?.length === 1;
  useEffect(() => {
    if (state !== initialResponsesState) setOpen(false);
  }, [state]);

  return (
    <div className="grid gap-3">
      <form id={formName} action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="formId" value={formId} />
        {back ? <input type="hidden" name="back" value={back} /> : null}
        {ids?.map((id) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
        {view === "inbox" ? (
          <Button
            type="submit"
            name="action"
            value="spam"
            variant="outline"
            size="sm"
            disabled={pending}
          >
            {one ? "Move to Spam" : "Move selected to Spam"}
          </Button>
        ) : (
          <Button
            type="submit"
            name="action"
            value="restore"
            variant="outline"
            size="sm"
            disabled={pending}
          >
            {one ? "Not spam" : "Selected are not spam"}
          </Button>
        )}
        {canDelete ? (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger
              render={<Button type="button" variant="destructive" size="sm" disabled={pending} />}
            >
              {one ? "Delete" : "Delete selected"}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {one ? "Delete this response?" : "Delete the selected responses?"}
                </DialogTitle>
                <DialogDescription>
                  Their answers and files are deleted. It cannot be undone. This month's response
                  count stays as it is.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
                <Button
                  type="submit"
                  form={formName}
                  name="action"
                  value="delete"
                  variant="destructive"
                  disabled={pending}
                  aria-busy={pending}
                >
                  {pending ? "Deleting…" : "Delete"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        ) : null}
        {pending ? (
          <span className="text-sm text-muted-foreground" role="status">
            Working…
          </span>
        ) : null}
      </form>
      {state.status === "error" ? <FormError message={state.message} /> : null}
      {state.status === "done" ? (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** Ticks or clears every row checkbox that belongs to `formName`. */
export function SelectAll({ formName }: { formName: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Select all on this page"
      className="size-4 accent-primary"
      onChange={(e) => {
        const boxes = document.querySelectorAll<HTMLInputElement>(
          `input[type=checkbox][name=ids][form="${formName}"]`,
        );
        for (const box of boxes) box.checked = e.currentTarget.checked;
      }}
    />
  );
}

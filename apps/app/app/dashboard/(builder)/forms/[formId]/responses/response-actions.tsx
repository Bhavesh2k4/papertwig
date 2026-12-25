"use client";

import type { InboxView, ResponseAction } from "@papertwig/core/inbox";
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
import { createContext, useContext, useState } from "react";

/** What the tab lends to the buttons in it: one action at a time, its result shown on top. */
export type Acting = {
  view: InboxView;
  /** Deleting is the owner's (core canManageWorkspace); the action checks again. */
  canDelete: boolean;
  pending: boolean;
  act: (action: ResponseAction, ids: readonly string[]) => void;
};
export const ActingContext = createContext<Acting | null>(null);

// The buttons for one response or several: Move to Spam (Inbox) or Not spam (Spam), and
// Delete after a confirmation.
export function ResponseActions({ ids }: { ids: readonly string[] }) {
  const acting = useContext(ActingContext);
  const [open, setOpen] = useState(false);
  if (!acting) return null;
  const { view, canDelete, pending, act } = acting;
  const what = ids.length === 1 ? "this response" : `${ids.length} responses`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => act(view === "inbox" ? "spam" : "restore", ids)}
      >
        {view === "inbox" ? "Move to Spam" : "Not spam"}
      </Button>
      {canDelete ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={<Button type="button" variant="destructive" size="sm" disabled={pending} />}
          >
            Delete
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete {what}?</DialogTitle>
              <DialogDescription>
                Deletes the answers and files for good. This month's response count stays as it is.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setOpen(false);
                  act("delete", ids);
                }}
              >
                Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

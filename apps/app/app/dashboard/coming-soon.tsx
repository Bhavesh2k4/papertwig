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

export type ComingSoon = { title: string; description: string };

// Placeholders for features that are planned but not built (owner, 2026-12-15): the
// control is there and says so, rather than leading nowhere.
export const COMING_SOON = {
  invite: {
    title: "Invites are coming soon",
    description: "Soon you can invite people to work in this workspace with you.",
  },
  workspace: {
    title: "More workspaces are coming soon",
    description: "Soon you can make more workspaces, for example one per client.",
  },
} satisfies Record<string, ComingSoon>;

/** Opened by its owner (a menu item cannot hold a dialog that outlives the menu). */
export function ComingSoonDialog({
  value,
  onClose,
}: {
  value: ComingSoon | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={value !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{value?.title}</DialogTitle>
          <DialogDescription>{value?.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button />}>OK</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

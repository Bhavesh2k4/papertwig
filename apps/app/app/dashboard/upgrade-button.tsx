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

// A placeholder until billing (Phase 6): "Upgrade" says paid plans are not open yet,
// rather than leading nowhere. Phase 6 points it at checkout. Owner, 2026-12-15.
export function UpgradeButton({ className }: { className?: string }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" className={className} />}>Upgrade</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Paid plans are coming soon</DialogTitle>
          <DialogDescription>
            Starter and Pro aren’t open yet. Until they are, every workspace is on Free and nothing
            is charged.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button />}>OK</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

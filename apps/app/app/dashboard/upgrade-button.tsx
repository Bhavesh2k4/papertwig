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
import { cn } from "@papertwig/ui/lib/utils";

// A placeholder until billing (Phase 6): "Upgrade" says paid plans are not open yet,
// rather than leading nowhere. Phase 6 points it at checkout. Owner, 2026-12-15.
export function UpgradeButton({
  className,
  variant = "button",
}: {
  className?: string;
  /** "link": a green word in a line of text (the sidebar's usage meter). */
  variant?: "button" | "link";
}) {
  const trigger =
    variant === "link" ? (
      <button
        type="button"
        className={cn(
          "rounded-sm font-semibold text-success underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      />
    ) : (
      <Button size="sm" className={className} />
    );
  return (
    <Dialog>
      <DialogTrigger render={trigger}>Upgrade</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Paid plans are coming soon</DialogTitle>
          <DialogDescription>
            Starter and Pro aren’t on sale yet. Until they are, nothing is charged.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button />}>OK</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

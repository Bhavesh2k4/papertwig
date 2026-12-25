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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { EllipsisIcon } from "lucide-react";

/**
 * A row's ⋯ menu: shown on hover, when the row is selected or focused, and always on touch
 * screens (or always, with `always`). An item without onClick is disabled.
 */
export function RowMenu({
  label,
  items,
  always,
}: {
  label: string;
  items: { label: string; onClick: (() => void) | undefined; destructive?: boolean }[];
  always?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            className={
              always
                ? "text-subtle-foreground"
                : "opacity-0 group-hover:opacity-100 group-data-selected:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
            }
          />
        }
      >
        <EllipsisIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.label}
            disabled={!item.onClick}
            variant={item.destructive ? "destructive" : undefined}
            onClick={item.onClick}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The same question in place, under a row of a list. */
export function AskDelete({
  text,
  onDelete,
  onKeep,
}: {
  text: string;
  onDelete: () => void;
  onKeep: () => void;
}) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
      {text}
      <Button size="xs" variant="outline" onClick={onDelete}>
        Delete
      </Button>
      <Button size="xs" variant="ghost" onClick={onKeep}>
        Keep
      </Button>
    </div>
  );
}

export function ConfirmDelete({
  open,
  title,
  description,
  action,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={onConfirm}>
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

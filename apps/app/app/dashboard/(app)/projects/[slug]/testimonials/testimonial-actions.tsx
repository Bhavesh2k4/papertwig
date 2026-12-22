"use client";

import type { TestimonialStatus } from "@papertwig/core/testimonial";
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
import { initialState } from "../../../../form-state";
import { decideTestimonialsAction } from "./actions";

// The approval queue's buttons (Phase 8 slice 3), for the testimonials of one tab: Approve
// (unless approved), Reject (unless rejected), and Delete after a confirmation, the owner's
// only (the action checks again). For one testimonial `ids` holds it and `name` says whose
// it is to screen readers; for the selected ones, the row checkboxes join this form
// through their `form` attribute (`formName`), as on the responses table.
export function TestimonialActions({
  formName,
  projectId,
  show,
  canDelete,
  ids,
  name,
}: {
  formName: string;
  projectId: string;
  show: TestimonialStatus;
  canDelete: boolean;
  ids?: string[];
  name?: string;
}) {
  const [state, action, pending] = useActionState(decideTestimonialsAction, initialState);
  const [open, setOpen] = useState(false);
  const one = ids?.length === 1;
  // For one, its name for screen readers ("Approve the testimonial of Ada"), not on the page.
  const label = (verb: string) =>
    name ? { "aria-label": `${verb} the testimonial of ${name}` } : {};
  useEffect(() => {
    if (state !== initialState) setOpen(false);
  }, [state]);

  return (
    <div className="grid gap-2">
      <form id={formName} action={action} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="projectId" value={projectId} />
        {ids?.map((id) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
        {show !== "approved" ? (
          <Button
            type="submit"
            name="action"
            value="approve"
            size="sm"
            disabled={pending}
            {...label("Approve")}
          >
            {one ? "Approve" : "Approve selected"}
          </Button>
        ) : null}
        {show !== "rejected" ? (
          <Button
            type="submit"
            name="action"
            value="reject"
            variant="outline"
            size="sm"
            disabled={pending}
            {...label("Reject")}
          >
            {one ? "Reject" : "Reject selected"}
          </Button>
        ) : null}
        {canDelete ? (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger
              render={
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={pending}
                  {...label("Delete")}
                />
              }
            >
              {one ? "Delete" : "Delete selected"}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {one ? "Delete this testimonial?" : "Delete the selected testimonials?"}
                </DialogTitle>
                <DialogDescription>
                  {one
                    ? "Its words and photo are deleted. It cannot be undone. It frees a place under your plan's testimonials."
                    : "Their words and photos are deleted. It cannot be undone. Each frees a place under your plan's testimonials."}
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
      {state.status === "done" && !one ? (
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
    <label className="flex items-center gap-2 text-sm font-medium">
      <input
        type="checkbox"
        className="size-4 accent-primary"
        onChange={(e) => {
          const boxes = document.querySelectorAll<HTMLInputElement>(
            `input[type=checkbox][name=ids][form="${formName}"]`,
          );
          for (const box of boxes) box.checked = e.currentTarget.checked;
        }}
      />
      Select all shown
    </label>
  );
}

"use client";

import { Button, buttonVariants } from "@papertwig/ui/components/button";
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
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { FormError } from "../form-error";
import { initialState } from "../form-state";
import { deleteFormAction } from "./actions";

function DeleteForm({ id, setOpen }: { id: string; setOpen: (open: boolean) => void }) {
  const [state, action, pending] = useActionState(deleteFormAction, initialState);
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state, setOpen]);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Deleting…" : "Delete form"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function FormRowActions({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex shrink-0 gap-2">
      <Link
        href={`/dashboard/forms/${id}`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Edit<span className="sr-only"> {name}</span>
      </Link>
      <Link
        href={`/dashboard/forms/${id}/responses`}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        Responses<span className="sr-only"> to {name}</span>
      </Link>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button variant="destructive" size="sm" />}>
          Delete<span className="sr-only"> {name}</span>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {name}?</DialogTitle>
            <DialogDescription>
              This deletes the form and its draft. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {open ? <DeleteForm id={id} setOpen={setOpen} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

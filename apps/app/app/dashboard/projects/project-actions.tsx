"use client";

import { NAME_MAX } from "@papertwig/core/project-rules";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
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
import { deleteProjectAction, renameProjectAction } from "./actions";
import { Field } from "./field";
import { type FormState, initialState } from "./form-state";

type Props = { id: string; name: string; host: string };

// Closes the dialog once its action succeeds. Each opening starts from a fresh form.
function useDialogAction(
  fn: (prev: FormState, formData: FormData) => Promise<FormState>,
  setOpen: (open: boolean) => void,
) {
  const [state, action, pending] = useActionState(fn, initialState);
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state, setOpen]);
  return { state, action, pending };
}

function FormError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

function RenameForm({ id, name, setOpen }: Props & { setOpen: (open: boolean) => void }) {
  const { state, action, pending } = useDialogAction(renameProjectAction, setOpen);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <Field
        id={`rename-${id}`}
        name="name"
        label="Name"
        maxLength={NAME_MAX}
        error={state.fields?.name}
        defaultValue={state.values?.name ?? name}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteForm({ id, setOpen }: Props & { setOpen: (open: boolean) => void }) {
  const { state, action, pending } = useDialogAction(deleteProjectAction, setOpen);
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Deleting…" : "Delete project"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ProjectActions(props: Props) {
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <div className="flex gap-2">
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogTrigger render={<Button variant="outline" size="sm" />}>
          Rename<span className="sr-only"> {props.name}</span>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>The address {props.host} stays the same.</DialogDescription>
          </DialogHeader>
          {renameOpen ? <RenameForm {...props} setOpen={setRenameOpen} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogTrigger render={<Button variant="destructive" size="sm" />}>
          Delete<span className="sr-only"> {props.name}</span>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {props.name}?</DialogTitle>
            <DialogDescription>
              This cannot be undone. The address {props.host} becomes free for anyone to take.
            </DialogDescription>
          </DialogHeader>
          {deleteOpen ? <DeleteForm {...props} setOpen={setDeleteOpen} /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

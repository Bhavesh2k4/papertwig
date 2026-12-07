"use client";

import { NAME_MAX } from "@papertwig/core/project-rules";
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
import { useActionState, useState } from "react";
import { Field } from "../field";
import { FormError } from "../form-error";
import { type FormState, initialState } from "../form-state";
import { deleteWorkspaceAction, renameWorkspaceAction, updateProfileAction } from "./actions";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// One name field and a Save button; says "Saved." once the action succeeds.
function NameForm({
  id,
  label,
  current,
  fn,
  autoComplete,
}: {
  id: string;
  label: string;
  current: string;
  fn: Action;
  autoComplete?: string;
}) {
  const [state, action, pending] = useActionState(fn, initialState);
  return (
    <form action={action} className="grid max-w-md gap-4">
      <FormError message={state.message} />
      <Field
        id={id}
        name="name"
        label={label}
        maxLength={NAME_MAX}
        autoComplete={autoComplete}
        error={state.fields?.name}
        defaultValue={state.values?.name ?? current}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {state.status === "done" && !pending ? "Saved." : ""}
        </p>
      </div>
    </form>
  );
}

export function ProfileForm({ name }: { name: string }) {
  return (
    <NameForm
      id="profile-name"
      label="Your name"
      current={name}
      fn={updateProfileAction}
      autoComplete="name"
    />
  );
}

export function WorkspaceForm({ name }: { name: string }) {
  return (
    <NameForm
      id="workspace-name"
      label="Workspace name"
      current={name}
      fn={renameWorkspaceAction}
    />
  );
}

function DeleteForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(deleteWorkspaceAction, initialState);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <Field
        id="delete-confirm"
        name="confirm"
        label={`Type “${name}” to confirm`}
        maxLength={NAME_MAX}
        error={state.fields?.confirm}
        defaultValue={state.values?.confirm}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
          {pending ? "Deleting…" : "Delete workspace"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteWorkspace({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="destructive" />}>Delete workspace</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This deletes every project in it and cannot be undone. Project addresses become free for
            anyone to take. Your account stays, with a new empty workspace.
          </DialogDescription>
        </DialogHeader>
        {open ? <DeleteForm name={name} /> : null}
      </DialogContent>
    </Dialog>
  );
}

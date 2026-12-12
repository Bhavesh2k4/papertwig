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
import { Input } from "@papertwig/ui/components/input";
import { useActionState, useState } from "react";
import { Field } from "../../field";
import { FormError } from "../../form-error";
import { type FormState, initialState } from "../../form-state";
import { deleteWorkspaceAction, renameWorkspaceAction, updateProfileAction } from "./actions";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// One settings row: label on the left (above on phones), the control on the right.
export function SettingsRow({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    // A line between rows only: React puts hidden inputs first in a form with an action,
    // so :first-child would not be the first row.
    <div
      data-settings-row
      className="grid gap-2 border-divider py-[22px] md:grid-cols-[220px_1fr] md:gap-8 [[data-settings-row]+&]:border-t"
    >
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm font-semibold">
          {label}
        </label>
      ) : (
        <div className="text-sm font-semibold">{label}</div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// A card section whose one name field saves with the bar at its foot. `children` are
// more rows shown after the field (read-only, outside what Save sends).
function NameForm({
  id,
  label,
  current,
  fn,
  autoComplete,
  before,
  children,
}: {
  id: string;
  label: string;
  current: string;
  fn: Action;
  autoComplete?: string;
  before?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(fn, initialState);
  const [dirty, setDirty] = useState(false);
  const error = state.fields?.name;
  let status = dirty ? "Unsaved changes" : "No unsaved changes";
  if (state.status === "done" && !pending && !dirty) status = "Saved.";
  return (
    <form
      action={action}
      onInput={(e) => {
        const input = e.currentTarget.elements.namedItem("name");
        if (input instanceof HTMLInputElement) setDirty(input.value !== current);
      }}
      onSubmit={() => setDirty(false)}
      className="rounded-xl border border-border bg-card px-6"
    >
      {before}
      <SettingsRow label={label} htmlFor={id}>
        <div className="grid gap-2">
          <FormError message={state.message} />
          <Input
            id={id}
            name="name"
            required
            maxLength={NAME_MAX}
            autoComplete={autoComplete ?? "off"}
            defaultValue={state.values?.name ?? current}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="md:max-w-[380px]"
          />
          {error ? (
            <p id={`${id}-error`} className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </SettingsRow>
      {children}
      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-divider py-3.5">
        <p role="status" className="mr-auto text-[0.8125rem] text-subtle-foreground">
          {status}
        </p>
        <Button type="submit" disabled={pending} aria-busy={pending} className="max-sm:w-full">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

export function ProfileForm({ name, before }: { name: string; before: React.ReactNode }) {
  return (
    <NameForm
      id="profile-name"
      label="Name"
      current={name}
      fn={updateProfileAction}
      autoComplete="name"
      before={before}
    />
  );
}

export function WorkspaceForm({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <NameForm id="workspace-name" label="Workspace name" current={name} fn={renameWorkspaceAction}>
      {children}
    </NameForm>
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
      <DialogTrigger
        render={
          <Button
            variant="outline"
            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5 max-sm:w-full"
          />
        }
      >
        Delete workspace
      </DialogTrigger>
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

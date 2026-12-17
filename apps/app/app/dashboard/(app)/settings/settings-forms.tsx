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
import { useActionState, useEffect, useRef, useState } from "react";
import { Field } from "../../field";
import { FormError } from "../../form-error";
import { type FormState, initialState } from "../../form-state";
import { deleteWorkspaceAction, renameWorkspaceAction, updateProfileAction } from "./actions";
import { rowClass } from "./rows";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

// A row whose one name field saves itself, on Enter or when the field loses focus after a
// change. "Saved" shows beside it after. `hidden` is the name screen readers hear in place
// of the short visible label ("Workspace name" for "Name"). `fields` are sent along unseen
// (a project's id).
export function NameRow({
  id,
  label,
  hidden,
  current,
  fn,
  autoComplete,
  placeholder,
  fields,
}: {
  id: string;
  label: string;
  hidden?: string;
  current: string;
  fn: Action;
  autoComplete?: string;
  placeholder?: string;
  fields?: Record<string, string>;
}) {
  const [state, action, pending] = useActionState(fn, initialState);
  const [dirty, setDirty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // A name typed before the page was ready changed nothing in state: check it once ready.
  useEffect(() => {
    if (input.current && input.current.value !== current) setDirty(true);
  }, [current]);
  const error = state.fields?.name;
  const status = pending ? "Saving…" : state.status === "done" && !dirty ? "Saved" : "";
  return (
    <form
      action={action}
      onInput={(e) => {
        const field = e.currentTarget.elements.namedItem("name");
        if (field instanceof HTMLInputElement) setDirty(field.value !== current);
      }}
      onSubmit={() => setDirty(false)}
      className={rowClass}
    >
      {Object.entries(fields ?? {}).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="grid w-full gap-1.5 sm:w-auto">
        <FormError message={state.message} />
        <div className="flex items-center justify-end">
          <p
            role="status"
            className={`mr-2.5 shrink-0 text-xs font-medium empty:mr-0 ${pending ? "text-muted-foreground" : "text-success"}`}
          >
            {status}
          </p>
          <Input
            ref={input}
            id={id}
            name="name"
            required
            maxLength={NAME_MAX}
            autoComplete={autoComplete ?? "off"}
            placeholder={placeholder}
            defaultValue={state.values?.name ?? current}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            aria-label={hidden}
            onBlur={(e) => {
              if (dirty && !pending) e.currentTarget.form?.requestSubmit();
            }}
            className="min-w-0 flex-1 sm:w-64 sm:flex-none"
          />
        </div>
        {error ? (
          <p id={`${id}-error`} className="text-sm text-destructive sm:text-right">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export function ProfileName({ name }: { name: string }) {
  return (
    <NameRow
      id="profile-name"
      label="Name"
      current={name}
      fn={updateProfileAction}
      autoComplete="name"
      placeholder="Your name"
    />
  );
}

export function WorkspaceName({ name }: { name: string }) {
  return (
    <NameRow
      id="workspace-name"
      label="Name"
      hidden="Workspace name"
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
      <DialogTrigger
        render={
          <Button
            variant="outline"
            className="border-destructive/30 text-destructive hover:border-destructive hover:bg-destructive/5"
          />
        }
      >
        Delete<span className="sr-only"> workspace</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            This deletes every project in it and cannot be undone. Project addresses become free for
            anyone to take. Your account stays: you move to another of your workspaces, or a new
            empty one if this was the only one.
          </DialogDescription>
        </DialogHeader>
        {open ? <DeleteForm name={name} /> : null}
      </DialogContent>
    </Dialog>
  );
}

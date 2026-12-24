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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { EllipsisIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { copyText } from "../../copy-button";
import { Field } from "../../field";
import { FormError } from "../../form-error";
import { type FormState, initialState } from "../../form-state";
import { PROJECTS_HREF } from "../../nav";
import { NameRow } from "../settings/settings-forms";
import { deleteProjectAction, renameProjectAction } from "./actions";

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

// The button stays off until the project's name is typed, so a slip of the menu cannot
// delete it.
function DeleteForm({ id, name, setOpen }: Props & { setOpen: (open: boolean) => void }) {
  const { state, action, pending } = useDialogAction(deleteProjectAction, setOpen);
  const [typed, setTyped] = useState("");
  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="id" value={id} />
      <FormError message={state.message} />
      <div className="grid gap-2">
        <Label htmlFor={`delete-${id}`}>Type “{name}” to confirm</Label>
        <Input
          id={`delete-${id}`}
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={pending || typed.trim() !== name}
          aria-busy={pending}
        >
          {pending ? "Deleting…" : "Delete project"}
        </Button>
      </DialogFooter>
    </form>
  );
}

// The ⋯ menu of one project card: its address (`url`), then rename and delete, each in its
// dialog. Delete is the owner's (`canDelete`); the action checks again.
export function ProjectActions({
  canDelete,
  url,
  ...props
}: Props & { url: string; canDelete: boolean }) {
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${props.name}`} />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-40">
          <DropdownMenuItem render={<a href={url} target="_blank" rel="noopener noreferrer" />}>
            View site<span className="sr-only"> (opens in a new tab)</span>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => copyText(url)}>Copy address</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setRenameOpen(true)}>Rename</DropdownMenuItem>
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDeleteOpen(true)}>
                Delete project…
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename project</DialogTitle>
            <DialogDescription>The address {props.host} stays the same.</DialogDescription>
          </DialogHeader>
          {renameOpen ? <RenameForm {...props} setOpen={setRenameOpen} /> : null}
        </DialogContent>
      </Dialog>
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {props.name}?</DialogTitle>
            <DialogDescription>
              This deletes its forms too and cannot be undone. The address {props.host} becomes free
              for anyone to take.
            </DialogDescription>
          </DialogHeader>
          {deleteOpen ? <DeleteForm {...props} setOpen={setDeleteOpen} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The project's name on its Settings page, saved like the workspace's. */
export function ProjectName({ id, name }: { id: string; name: string }) {
  return (
    <NameRow
      id="project-name"
      label="Name"
      hidden="Project name"
      current={name}
      fn={renameProjectAction}
      fields={{ id }}
    />
  );
}

/** Delete on the project's Settings page; afterwards the page is gone, so go to the list. */
export function DeleteProject(props: Props) {
  const router = useRouter();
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
        Delete<span className="sr-only"> project</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {props.name}?</DialogTitle>
          <DialogDescription>
            This deletes its forms too and cannot be undone. The address {props.host} becomes free
            for anyone to take.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <DeleteForm
            {...props}
            setOpen={(next) => {
              setOpen(next);
              if (!next) router.replace(PROJECTS_HREF);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

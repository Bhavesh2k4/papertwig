"use client";

import { splitTags } from "@papertwig/core/testimonial-organise";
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
import { Label } from "@papertwig/ui/components/label";
import { TagIcon } from "lucide-react";
import { useActionState, useEffect, useId, useState } from "react";
import { type FormState, initialState } from "../../../../form-state";
import { FieldError } from "../feedback/idea-forms";
import { addTagAction, tagTestimonialAction } from "./actions";

// Tags on testimonials (Phase 8 slice 4), the owner's and members' own: never on a wall.
// EditTags changes one testimonial's tags (commas between); AddTag adds one tag to the
// rows ticked for `formName` (the queue's bulk form). Both offer the project's tags.

const PRIVATE = "Only you and your team see tags.";

/** One testimonial's tags, in a dialog. */
export function EditTags({
  projectId,
  id,
  name,
  tags,
  known,
}: {
  projectId: string;
  id: string;
  /** Whose it is, for screen readers. */
  name: string;
  tags: string[];
  known: string[];
}) {
  const [state, action, pending] = useActionState(tagTestimonialAction, initialState);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(tags.join(", "));
  const [seen, setSeen] = useState<FormState>(initialState);
  const field = useId();
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state]);
  const error = state.status === "error" && state !== seen ? state.message : undefined;
  const chosen = splitTags(value);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setValue(tags.join(", "));
          setSeen(state);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button type="button" variant="ghost" size="sm" aria-label={`Edit the tags of ${name}`} />
        }
      >
        <TagIcon aria-hidden />
        Tags
      </DialogTrigger>
      <DialogContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="id" value={id} />
          <DialogHeader>
            <DialogTitle>Tags for {name}</DialogTitle>
            <DialogDescription>{PRIVATE} Put commas between them.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor={field}>Tags</Label>
            <Input
              id={field}
              name="tags"
              value={value}
              onChange={(e) => setValue(e.currentTarget.value)}
              maxLength={2000}
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${field}-error` : undefined}
            />
            <FieldError id={`${field}-error`} error={error} />
          </div>
          <KnownTags
            known={known.filter((t) => !chosen.includes(t))}
            onPick={(t) => setValue([...chosen, t].join(", "))}
          />
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Saving…" : "Save tags"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** One tag for the selected testimonials, in a dialog; the message shows beside the bar. */
export function AddTag({
  projectId,
  formName,
  known,
}: {
  projectId: string;
  formName: string;
  known: string[];
}) {
  const [state, action, pending] = useActionState(addTagAction, initialState);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [seen, setSeen] = useState<FormState>(initialState);
  const field = useId();
  useEffect(() => {
    if (state.status === "done") setOpen(false);
  }, [state]);
  // The rows' checkboxes belong to the bulk form; their ticked ids go with this one.
  const send = (formData: FormData) => {
    const boxes = document.querySelectorAll<HTMLInputElement>(
      `input[type=checkbox][name=ids][form="${formName}"]:checked`,
    );
    for (const box of boxes) formData.append("ids", box.value);
    action(formData);
  };
  const error = state.status === "error" && state !== seen ? state.message : undefined;

  return (
    <div className="grid gap-2">
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) {
            setValue("");
            setSeen(state);
          }
        }}
      >
        <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
          <TagIcon aria-hidden />
          Add a tag to selected
        </DialogTrigger>
        <DialogContent>
          <form action={send} className="grid gap-4">
            <input type="hidden" name="projectId" value={projectId} />
            <DialogHeader>
              <DialogTitle>Add a tag to the selected testimonials</DialogTitle>
              <DialogDescription>{PRIVATE} Their other tags stay.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={field}>Tag</Label>
              <Input
                id={field}
                name="tag"
                value={value}
                onChange={(e) => setValue(e.currentTarget.value)}
                autoComplete="off"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${field}-error` : undefined}
              />
              <FieldError id={`${field}-error`} error={error} />
            </div>
            <KnownTags known={known} onPick={setValue} />
            <DialogFooter>
              <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={pending} aria-busy={pending}>
                {pending ? "Adding…" : "Add tag"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {state.status === "done" && state.message ? (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** The project's tags not chosen yet, as buttons that add one. */
function KnownTags({ known, onPick }: { known: string[]; onPick: (tag: string) => void }) {
  if (known.length === 0) return null;
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Your tags</legend>
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
        {known.map((t) => (
          <Button key={t} type="button" variant="outline" size="xs" onClick={() => onPick(t)}>
            {t}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}

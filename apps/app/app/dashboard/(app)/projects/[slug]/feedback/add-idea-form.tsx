"use client";

import { IDEA_DETAILS_MAX, IDEA_TITLE_MAX } from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { Textarea } from "@papertwig/ui/components/textarea";
import { PlusIcon } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import { NativeSelect } from "../../../forms/native-select";
import { addIdeaAction } from "./idea-actions";
import { FieldError, Hidden, Saved } from "./idea-forms";

type Props = { projectId: string; categories: { id: string; name: string }[] };

/** The top bar's Add: the form in a panel that stays, so several ideas can go in. */
export function AddIdea(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PlusIcon aria-hidden strokeWidth={2.2} /> Add
        <span className="sr-only"> an idea</span>
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="gap-6 overflow-y-auto p-6 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
          <SheetTitle className="pr-8 text-lg font-semibold">Add an idea</SheetTitle>
          <AddIdeaForm {...props} />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The owner's own idea: straight onto the board, at no votes. */
function AddIdeaForm({ projectId, categories }: Props) {
  const [state, action, pending] = useActionState(addIdeaAction, initialState);
  const id = useId();
  const typed = state.status === "error" ? state.values : undefined;
  const title = state.fields?.title;
  const details = state.fields?.details;
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <Hidden projectId={projectId} />
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>Title</Label>
        <Input
          id={`${id}-title`}
          name="title"
          required
          maxLength={IDEA_TITLE_MAX}
          autoComplete="off"
          defaultValue={typed?.title ?? ""}
          aria-invalid={title ? true : undefined}
          aria-describedby={title ? `${id}-title-error` : undefined}
        />
        <FieldError id={`${id}-title-error`} error={title} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-details`}>
          Details <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={`${id}-details`}
          name="details"
          maxLength={IDEA_DETAILS_MAX}
          defaultValue={typed?.details ?? ""}
          aria-invalid={details ? true : undefined}
          aria-describedby={details ? `${id}-details-error` : undefined}
        />
        <FieldError id={`${id}-details-error`} error={details} />
      </div>
      {categories.length > 0 ? (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-tag`}>Tag</Label>
          <NativeSelect id={`${id}-tag`} name="categoryId" defaultValue={typed?.categoryId ?? ""}>
            <option value="">None</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Adding…" : "Add idea"}
        </Button>
        <Saved state={state} pending={pending} text="Added to the board." />
      </div>
    </form>
  );
}

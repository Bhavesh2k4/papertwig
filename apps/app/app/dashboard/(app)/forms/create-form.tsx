"use client";

import { formSlug, freeSlug } from "@papertwig/core";
import { type FormTemplate, TEMPLATE_NAMES } from "@papertwig/core/form-templates";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { DialogClose, DialogFooter } from "@papertwig/ui/components/dialog";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Link2Icon } from "lucide-react";
import { useActionState, useState } from "react";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { createFormAction } from "./actions";

const PLACEHOLDER: Record<FormTemplate, string> = { blank: "Contact us", waitlist: "Waitlist" };

/**
 * A name, and the address it will get, worked out as the server does (`taken`: the
 * project's form slugs). On success the action opens the new form's builder.
 */
export function CreateForm({
  project,
  host,
  taken,
  template,
}: {
  project: { id: string; name: string };
  host: string;
  taken: readonly string[];
  template: FormTemplate;
}) {
  const [state, action, pending] = useActionState(createFormAction, initialState);
  const [name, setName] = useState(state.values?.name ?? TEMPLATE_NAMES[template]);
  const typed = name.trim() !== "";
  const slug = freeSlug(formSlug(typed ? name : PLACEHOLDER[template]), new Set(taken));
  const error = state.fields?.name;

  return (
    <form action={action} className="grid gap-5">
      <FormError message={state.message ?? state.fields?.projectId} />
      <input type="hidden" name="projectId" value={project.id} />
      <input type="hidden" name="template" value={template} />
      <div className="grid gap-2">
        <Label htmlFor="form-name">Name</Label>
        <Input
          id="form-name"
          name="name"
          required
          autoFocus
          maxLength={NAME_MAX}
          autoComplete="off"
          placeholder={PLACEHOLDER[template]}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "form-name-error form-address" : "form-address"}
          className="h-10"
        />
        {error ? (
          <p id="form-name-error" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <p
          id="form-address"
          className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground"
        >
          <Link2Icon aria-hidden className="size-3.5 shrink-0" />
          <span className="sr-only">Address once published: </span>
          <span className="min-w-0 truncate font-mono text-xs">
            {host}/
            <span
              className={typed ? "text-foreground transition-colors" : "text-subtle-foreground"}
            >
              {slug}
            </span>
          </span>
        </p>
      </div>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Creating…" : template === "waitlist" ? "Create waitlist" : "Create form"}
        </Button>
      </DialogFooter>
    </form>
  );
}

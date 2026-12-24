"use client";

import { formSlug, freeSlug } from "@papertwig/core";
import { type FormTemplate, TEMPLATE_NAMES } from "@papertwig/core/form-templates";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { DialogClose, DialogTitle } from "@papertwig/ui/components/dialog";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { createFormAction } from "./actions";
import { FormPreview } from "./form-preview";

const PLACEHOLDER: Record<FormTemplate, string> = { blank: "Contact us", waitlist: "Waitlist" };

/**
 * Name on the left, with the link it will get, worked out as the server does (`taken`: the
 * project's form slugs); a live preview of the form's page on the right (wide screens
 * only), as on "New project". On success the action opens the new form's builder.
 */
export function CreateForm({
  project,
  host,
  taken,
  template,
  nameRef,
}: {
  project: { id: string; name: string };
  host: string;
  taken: readonly string[];
  template: FormTemplate;
  nameRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [state, action, pending] = useActionState(createFormAction, initialState);
  const [name, setName] = useState(state.values?.name ?? TEMPLATE_NAMES[template]);
  const typed = name.trim() !== "";
  const slug = freeSlug(formSlug(typed ? name : PLACEHOLDER[template]), new Set(taken));
  const error = state.fields?.name;

  // The dialog focuses Name a frame after it opens (initialFocus), and drops that if anything
  // else moves focus first, which a slow device can do. Two frames on, if focus is still
  // outside the form, Name takes it.
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const input = nameRef.current;
        if (input && !input.form?.contains(document.activeElement)) input.focus();
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [nameRef]);
  const waitlist = template === "waitlist";
  // When it is too long, the host gives way first: the slug is the part being chosen.
  const address = (
    <span className="flex min-w-0">
      <span className="min-w-0 truncate text-subtle-foreground">{host}</span>
      <span
        className={`max-w-[70%] shrink-0 truncate ${typed ? "text-foreground" : "text-subtle-foreground"}`}
      >
        /{slug}
      </span>
    </span>
  );

  return (
    <div className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form action={action} className="flex flex-col gap-5 p-4 sm:p-6 md:p-7">
        <DialogTitle className="font-display text-2xl leading-none font-extrabold tracking-[-0.03em]">
          {waitlist ? "New waitlist" : "New form"}
        </DialogTitle>
        <FormError message={state.message ?? state.fields?.projectId}>
          {state.waitlistId ? (
            <>
              {" "}
              <Link href={`/dashboard/forms/${state.waitlistId}`}>Open it</Link>
            </>
          ) : null}
        </FormError>
        <input type="hidden" name="projectId" value={project.id} />
        <input type="hidden" name="template" value={template} />
        <div className="grid gap-2">
          <Label htmlFor="form-name">Name</Label>
          <Input
            ref={nameRef}
            id="form-name"
            name="name"
            required
            maxLength={NAME_MAX}
            autoComplete="off"
            placeholder={PLACEHOLDER[template]}
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "form-name-error" : undefined}
            className="h-10"
          />
          {error ? (
            <p id="form-name-error" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2">
          <p aria-hidden className="text-sm font-medium">
            Link
          </p>
          <p
            id="form-address"
            className="flex h-10 min-w-0 items-center rounded-lg border border-dashed border-border bg-muted/50 px-3 font-mono text-[0.8125rem]"
          >
            <span className="sr-only">Link: </span>
            {address}
          </p>
        </div>
        <div className="mt-auto flex gap-2 pt-1">
          <Button
            type="submit"
            disabled={pending}
            aria-busy={pending}
            className="h-10 px-4 max-sm:flex-1"
          >
            {pending ? "Creating…" : waitlist ? "Create waitlist" : "Create form"}
          </Button>
          <DialogClose
            render={<Button type="button" variant="outline" className="h-10 px-4 max-sm:flex-1" />}
          >
            Cancel
          </DialogClose>
        </div>
      </form>
      <FormPreview
        name={typed ? name : ""}
        address={address}
        waitlist={waitlist}
        // Tall enough that the preview's button shows; a waitlist has two questions.
        className={`${waitlist ? "min-h-[376px]" : "min-h-[340px]"} max-md:hidden`}
      />
    </div>
  );
}

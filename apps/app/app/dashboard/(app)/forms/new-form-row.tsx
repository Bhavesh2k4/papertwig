"use client";

import { formSlug, freeSlug } from "@papertwig/core";
import { type FormTemplate, TEMPLATE_NAMES } from "@papertwig/core/form-templates";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Badge } from "@papertwig/ui/components/badge";
import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { bareInput, CreateButton, useInPlace } from "../../create-in-place";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { NEW_FORM_LINK } from "../../nav";
import { createFormAction } from "./actions";

/**
 * "New form" or "New waitlist": a row at the top of the project's forms. Under the name, the
 * link it will get, worked out as the server does (`taken`: the project's form slugs). On
 * success the action opens the new form's builder.
 */
export function NewFormRow({
  projectId,
  host,
  taken,
  template,
  closeHref,
}: {
  projectId: string;
  host: string;
  taken: readonly string[];
  template: FormTemplate;
  closeHref: string;
}) {
  const [state, action, pending] = useActionState(createFormAction, initialState);
  const { nameRef, onKeyDown, close } = useInPlace(closeHref, NEW_FORM_LINK);
  const [name, setName] = useState(TEMPLATE_NAMES[template]);
  // What was typed before the page was ready.
  useEffect(() => {
    if (nameRef.current) setName(nameRef.current.value);
  }, [nameRef]);
  const typed = name.trim() !== "";
  const waitlist = template === "waitlist";
  const error = state.fields?.name;
  return (
    <form
      action={action}
      aria-label={waitlist ? "New waitlist" : "New form"}
      onKeyDown={onKeyDown}
      className="grid gap-4 border-b border-border bg-blue-50 py-5 pr-2.5 pl-[18px]"
    >
      <FormError message={state.message ?? state.fields?.projectId}>
        {state.waitlistId ? (
          <>
            {" "}
            <Link href={`/dashboard/forms/${state.waitlistId}`}>Open it</Link>
          </>
        ) : null}
      </FormError>
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="template" value={template} />
      <div className="flex items-center gap-x-3 gap-y-4 max-sm:flex-wrap">
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <div className="flex items-center gap-2">
            <label htmlFor="form-name" className="sr-only">
              Name
            </label>
            <input
              ref={nameRef}
              id="form-name"
              name="name"
              required
              maxLength={NAME_MAX}
              autoComplete="off"
              placeholder={waitlist ? "Name your waitlist" : "Name your form"}
              defaultValue={state.values?.name ?? TEMPLATE_NAMES[template]}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "form-name-error" : undefined}
              className={cn(bareInput, "w-full text-xl font-semibold tracking-[-0.015em]")}
            />
            {waitlist ? <Badge variant="tool">Waitlist</Badge> : null}
          </div>
          {/* When it is too long, the host gives way first: the slug is what is being chosen. */}
          <p id="form-address" className="mt-1 flex min-w-0 text-[0.8125rem]">
            <span className="sr-only">Link: </span>
            <span className="min-w-0 truncate text-muted-foreground">{host}</span>
            <span
              className={cn(
                "max-w-[70%] shrink-0 truncate",
                typed ? "font-medium" : "text-muted-foreground",
              )}
            >
              /{freeSlug(formSlug(typed ? name : "Untitled"), new Set(taken))}
            </span>
          </p>
          {error ? (
            <p id="form-name-error" className="mt-1.5 text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
        <CreateButton pending={pending} className="h-10 px-4">
          {waitlist ? "Create waitlist" : "Create form"}
        </CreateButton>
        {close}
      </div>
    </form>
  );
}

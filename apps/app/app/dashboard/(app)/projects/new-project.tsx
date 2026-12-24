"use client";

import { NAME_MAX, SLUG_MAX, suggestProjectSlug } from "@papertwig/core/project-rules";
import { cn } from "@papertwig/ui/lib/utils";
import { useActionState, useRef, useState } from "react";
import { bareInput, CreateButton, useInPlace } from "../../create-in-place";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { NEW_PROJECT_LINK } from "../../nav";
import { createProjectAction } from "./actions";

/**
 * "New project": a card among the others, typed into. The address follows the name until it
 * is typed by hand. The fields stay uncontrolled, so what was typed before the page was
 * ready is kept. `suffix`: what follows the address in a project's host, from PAGES_URL.
 * Without `closeHref` it is a new workspace's first card, which cannot be closed.
 */
export function NewProject({ suffix, closeHref }: { suffix: string; closeHref: string | null }) {
  const [state, action, pending] = useActionState(createProjectAction, initialState);
  const { nameRef, onKeyDown, close } = useInPlace(closeHref, NEW_PROJECT_LINK);
  const typedSlug = useRef(false);
  const [length, setLength] = useState(0);
  const nameError = state.fields?.name;
  const slugError = state.fields?.slug;
  return (
    <form
      action={action}
      aria-label="New project"
      onKeyDown={onKeyDown}
      onInput={(e) => {
        const form = e.currentTarget;
        const name = form.elements.namedItem("name");
        const slug = form.elements.namedItem("slug");
        if (!(name instanceof HTMLInputElement) || !(slug instanceof HTMLInputElement)) return;
        if (e.target === slug) typedSlug.current = slug.value !== "";
        else if (e.target === name && !typedSlug.current)
          slug.value = suggestProjectSlug(name.value);
        setLength(slug.value.length);
      }}
      className="flex h-full min-h-60 flex-col overflow-hidden rounded-sm border border-border bg-blue-50"
    >
      <div className="grid flex-1 content-start gap-1 pt-4 pr-2.5 pb-4 pl-[18px]">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="size-3 shrink-0 rounded-[3px] bg-border" />
          <label htmlFor="project-name" className="sr-only">
            Name
          </label>
          <input
            ref={nameRef}
            id="project-name"
            name="name"
            required
            maxLength={NAME_MAX}
            autoComplete="off"
            placeholder="Name your project"
            defaultValue={state.values?.name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "project-name-error" : undefined}
            className={cn(bareInput, "h-8 flex-1 text-xl font-semibold tracking-[-0.015em]")}
          />
          {close}
        </div>
        {nameError ? (
          <p id="project-name-error" className="text-sm text-destructive">
            {nameError}
          </p>
        ) : null}
        <div className="flex min-w-0 items-baseline pr-2 text-[0.8125rem]">
          <label htmlFor="project-slug" className="sr-only">
            Address
          </label>
          {/* As wide as what is in it, so the rest of the address follows on. */}
          <input
            id="project-slug"
            name="slug"
            required
            size={Math.max(length, 8)}
            maxLength={SLUG_MAX}
            autoComplete="off"
            spellCheck={false}
            placeholder="address"
            defaultValue={state.values?.slug}
            aria-invalid={slugError ? true : undefined}
            aria-describedby={slugError ? "project-slug-error" : "project-slug-hint"}
            className={cn(
              bareInput,
              "max-w-[70%] border-b border-input font-medium [field-sizing:content] focus:border-foreground aria-invalid:border-destructive",
            )}
          />
          <span aria-hidden className="truncate text-muted-foreground">
            {suffix}
          </span>
        </div>
        {slugError ? (
          <p id="project-slug-error" className="mt-1 text-sm text-destructive">
            {slugError}
          </p>
        ) : (
          <p id="project-slug-hint" className="mt-1 text-[0.8125rem] text-muted-foreground">
            The address can’t be changed later.
          </p>
        )}
        <div className="mt-2 pr-2">
          <FormError message={state.message} />
        </div>
      </div>
      <CreateButton
        pending={pending}
        className="h-14 w-full justify-between rounded-none border-0 px-[18px] focus-visible:ring-inset"
      >
        Create project
      </CreateButton>
    </form>
  );
}

"use client";

import { NAME_MAX, SLUG_MAX, suggestProjectSlug } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useActionState, useEffect, useRef, useState } from "react";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { createProjectAction } from "./actions";
import { SitePreview } from "./site-preview";

/**
 * Name and address on the left, a live preview of the project's page on the right (wide
 * screens only). The address follows the name until it is typed by hand. The fields stay
 * uncontrolled, so what was typed before the page was ready is kept. `suffix`: what
 * follows the address in a project's host, from PAGES_URL.
 */
export function CreateProjectForm({
  suffix,
  title,
  onCancel,
  onDone,
}: {
  suffix: string;
  title: React.ReactNode;
  onCancel?: () => void;
  onDone?: () => void;
}) {
  const [state, action, pending] = useActionState(createProjectAction, initialState);
  const [preview, setPreview] = useState({
    name: state.values?.name ?? "",
    slug: state.values?.slug ?? "",
  });
  const typedSlug = useRef(false);
  useEffect(() => {
    if (state.status === "done") onDone?.();
  }, [state, onDone]);
  const nameError = state.fields?.name;
  const slugError = state.fields?.slug;

  return (
    <div className="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form
        action={action}
        onInput={(e) => {
          const form = e.currentTarget;
          const name = form.elements.namedItem("name");
          const slug = form.elements.namedItem("slug");
          if (!(name instanceof HTMLInputElement) || !(slug instanceof HTMLInputElement)) return;
          if (e.target === slug) typedSlug.current = slug.value !== "";
          else if (e.target === name && !typedSlug.current)
            slug.value = suggestProjectSlug(name.value);
          setPreview({ name: name.value, slug: slug.value });
        }}
        className="flex flex-col gap-5 p-4 sm:p-6 md:p-7"
      >
        {title}
        <FormError message={state.message} />
        <div className="grid gap-2">
          <Label htmlFor="project-name">Name</Label>
          <Input
            id="project-name"
            name="name"
            required
            maxLength={NAME_MAX}
            autoComplete="off"
            placeholder="Acme"
            defaultValue={state.values?.name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? "project-name-error" : undefined}
            className="h-10"
          />
          {nameError ? (
            <p id="project-name-error" className="text-sm text-destructive">
              {nameError}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="project-slug">Address</Label>
          <div className="flex h-10 items-center overflow-hidden rounded-lg border border-input bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-muted has-aria-invalid:border-destructive pointer-coarse:h-12">
            <input
              id="project-slug"
              name="slug"
              required
              maxLength={SLUG_MAX}
              autoComplete="off"
              spellCheck={false}
              placeholder="acme"
              defaultValue={state.values?.slug}
              aria-invalid={slugError ? true : undefined}
              aria-describedby={slugError ? "project-slug-error" : "project-slug-hint"}
              className="h-full min-w-0 flex-1 bg-transparent pl-3 font-mono text-[0.8125rem] outline-none"
            />
            <span
              aria-hidden
              className="shrink-0 pr-3 font-mono text-[0.8125rem] text-subtle-foreground"
            >
              {suffix}
            </span>
          </div>
          {slugError ? (
            <p id="project-slug-error" className="text-sm text-destructive">
              {slugError}
            </p>
          ) : (
            <p id="project-slug-hint" className="text-[0.8125rem] text-muted-foreground">
              Where its pages live. Can’t be changed later.
            </p>
          )}
        </div>
        <div className="mt-auto flex gap-2 pt-1">
          <Button
            type="submit"
            disabled={pending}
            aria-busy={pending}
            className="h-10 px-4 max-sm:flex-1"
          >
            {pending ? "Creating…" : "Create project"}
          </Button>
          {onCancel ? (
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              className="h-10 px-4 max-sm:flex-1"
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
      <SitePreview
        name={preview.name}
        slug={preview.slug.trim().toLowerCase()}
        suffix={suffix}
        className="min-h-[330px] max-md:hidden"
      />
    </div>
  );
}

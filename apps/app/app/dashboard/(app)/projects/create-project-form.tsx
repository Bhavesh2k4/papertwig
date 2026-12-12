"use client";

import { NAME_MAX, SLUG_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useActionState, useEffect } from "react";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { createProjectAction } from "./actions";

/** `suffix`: what follows the address in a project's host, from PAGES_URL. */
export function CreateProjectForm({
  suffix,
  onCancel,
  onDone,
}: {
  suffix: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(createProjectAction, initialState);
  useEffect(() => {
    if (state.status === "done") onDone();
  }, [state, onDone]);
  const nameError = state.fields?.name;
  const slugError = state.fields?.slug;
  return (
    <form action={action} className="grid gap-4 md:grid-cols-[1fr_1.4fr_auto] md:items-start">
      <div className="empty:hidden md:col-span-3">
        <FormError message={state.message} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="project-name" className="h-5">
          Name
        </Label>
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
        />
        {nameError ? (
          <p id="project-name-error" className="text-sm text-destructive">
            {nameError}
          </p>
        ) : null}
      </div>
      <div className="grid gap-2">
        <Label htmlFor="project-slug" className="h-5 gap-2">
          Address
          <span className="rounded bg-muted px-1.5 py-px text-[0.6875rem] font-semibold text-muted-foreground">
            Permanent
          </span>
        </Label>
        <div className="flex h-10 items-center overflow-hidden rounded-lg border border-input bg-card focus-within:border-ring focus-within:ring-3 focus-within:ring-muted has-aria-invalid:border-destructive pointer-coarse:h-12">
          <input
            id="project-slug"
            name="slug"
            required
            maxLength={SLUG_MAX}
            autoComplete="off"
            placeholder="acme"
            defaultValue={state.values?.slug}
            aria-invalid={slugError ? true : undefined}
            aria-describedby={["project-slug-suffix", slugError ? "project-slug-error" : ""]
              .join(" ")
              .trim()}
            className="h-full min-w-0 flex-1 bg-transparent pl-3 font-mono text-[0.8125rem] outline-none"
          />
          <span
            id="project-slug-suffix"
            className="shrink-0 pr-3 font-mono text-[0.8125rem] text-subtle-foreground"
          >
            {suffix}
          </span>
        </div>
        {slugError ? (
          <p id="project-slug-error" className="text-sm text-destructive">
            {slugError}
          </p>
        ) : null}
      </div>
      <div className="flex gap-2 md:mt-7">
        <Button type="button" variant="outline" onClick={onCancel} className="max-md:flex-1">
          Cancel
        </Button>
        <Button type="submit" disabled={pending} aria-busy={pending} className="max-md:flex-1">
          {pending ? "Creating…" : "Create project"}
        </Button>
      </div>
    </form>
  );
}

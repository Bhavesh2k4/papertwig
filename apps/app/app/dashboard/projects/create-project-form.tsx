"use client";

import { NAME_MAX, SLUG_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { useActionState } from "react";
import { Field } from "../field";
import { FormError } from "../form-error";
import { initialState } from "../form-state";
import { createProjectAction } from "./actions";

/** `exampleHost`: where a project called "your-address" would live, from PAGES_URL. */
export function CreateProjectForm({ exampleHost }: { exampleHost: string }) {
  const [state, action, pending] = useActionState(createProjectAction, initialState);
  return (
    <form action={action} className="grid gap-4 md:grid-cols-2 md:items-start">
      <div className="md:col-span-2 empty:hidden">
        <FormError message={state.message} />
      </div>
      <Field
        id="project-name"
        name="name"
        label="Name"
        maxLength={NAME_MAX}
        error={state.fields?.name}
        defaultValue={state.values?.name}
      />
      <Field
        id="project-slug"
        name="slug"
        label="Address"
        maxLength={SLUG_MAX}
        error={state.fields?.slug}
        defaultValue={state.values?.slug}
        hint={`Becomes ${exampleHost}. Letters, numbers and hyphens. You cannot change it later.`}
      />
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Creating…" : "Create project"}
        </Button>
        <p role="status" className="sr-only">
          {state.status === "done" ? "Project created." : ""}
        </p>
      </div>
    </form>
  );
}

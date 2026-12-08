"use client";

import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { Label } from "@papertwig/ui/components/label";
import { useActionState } from "react";
import { Field } from "../field";
import { FormError } from "../form-error";
import { initialState } from "../form-state";
import { createFormAction } from "./actions";
import { NativeSelect } from "./native-select";

// On success the action opens the new form's builder.
export function CreateForm({ projects }: { projects: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createFormAction, initialState);
  const projectError = state.fields?.projectId;
  return (
    <form action={action} className="grid gap-4 md:grid-cols-2 md:items-start">
      <div className="md:col-span-2 empty:hidden">
        <FormError message={state.message} />
      </div>
      <Field
        id="form-name"
        name="name"
        label="Name"
        maxLength={NAME_MAX}
        error={state.fields?.name}
        defaultValue={state.values?.name}
      />
      <div className="grid gap-2">
        <Label htmlFor="form-project">Project</Label>
        <NativeSelect
          id="form-project"
          name="projectId"
          defaultValue={state.values?.projectId ?? projects[0]?.id}
          aria-invalid={projectError ? true : undefined}
          aria-describedby={projectError ? "form-project-error" : undefined}
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        {projectError ? (
          <p id="form-project-error" className="text-sm text-destructive">
            {projectError}
          </p>
        ) : null}
      </div>
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Creating…" : "Create form"}
        </Button>
      </div>
    </form>
  );
}

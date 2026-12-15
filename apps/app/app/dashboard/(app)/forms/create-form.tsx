"use client";

import { FORM_TEMPLATES, type FormTemplate, TEMPLATE_NAMES } from "@papertwig/core/form-templates";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { useActionState, useState } from "react";
import { Field } from "../../field";
import { FormError } from "../../form-error";
import { initialState } from "../../form-state";
import { createFormAction } from "./actions";
import { TEMPLATE_CARDS, TemplateIcon, TemplateText } from "./template-cards";

const isTemplate = (v: string | undefined): v is FormTemplate =>
  FORM_TEMPLATES.some((t) => t === v);

// On success the action opens the new form's builder. The form goes in `project`, the
// project whose page this is.
export function CreateForm({
  project,
  template: initial,
}: {
  project: { id: string; name: string };
  template: FormTemplate;
}) {
  const [state, action, pending] = useActionState(createFormAction, initialState);
  const [template, setTemplate] = useState<FormTemplate>(
    isTemplate(state.values?.template) ? state.values.template : initial,
  );
  const projectError = state.fields?.projectId;

  // Swap the suggested name with the template, unless the owner typed their own.
  function pick(next: FormTemplate, form: HTMLFormElement | null) {
    const name = form?.elements.namedItem("name");
    if (name instanceof HTMLInputElement && name.value === TEMPLATE_NAMES[template]) {
      name.value = TEMPLATE_NAMES[next];
    }
    setTemplate(next);
  }

  return (
    <form action={action} className="grid gap-4">
      <div className="empty:hidden">
        <FormError message={state.message} />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Start from</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TEMPLATE_CARDS.map((c) => (
            <label
              key={c.template}
              className="relative flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-foreground has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 has-focus-visible:ring-offset-background"
            >
              <input
                type="radio"
                name="template"
                value={c.template}
                checked={template === c.template}
                onChange={(e) => pick(c.template, e.currentTarget.form)}
                className="sr-only"
              />
              <TemplateIcon template={c.template} />
              <TemplateText title={c.title} description={c.description} />
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id="form-name"
        name="name"
        label="Name"
        maxLength={NAME_MAX}
        error={state.fields?.name}
        defaultValue={state.values?.name ?? TEMPLATE_NAMES[initial]}
      />
      <input type="hidden" name="projectId" value={project.id} />
      {projectError ? <FormError message={projectError} /> : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending} aria-busy={pending} className="max-sm:w-full">
          {pending ? "Creating…" : template === "waitlist" ? "Create waitlist" : "Create form"}
        </Button>
      </div>
    </form>
  );
}

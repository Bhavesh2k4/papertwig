"use client";

import type { FormDefinition, Layout } from "@papertwig/core";
import { addSection, deleteSection, replaceSection, setLayout } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { PlusIcon, Trash2Icon } from "lucide-react";
import type { Edit } from "./builder";
import { Group, SelectField, TextField } from "./controls";

const LAYOUT_NAMES: Record<Layout, string> = {
  single: "All questions on one page",
  steps: "One question at a time",
  sections: "Pages of questions (sections)",
};

// Settings › General: the form's name, its layout and, for sections, the pages.
export function GeneralSettings({
  name,
  onRename,
  draft,
  edit,
}: {
  name: string;
  onRename: (name: string) => void;
  draft: FormDefinition;
  edit: Edit;
}) {
  const sections = draft.sections ?? [];
  return (
    <div className="grid gap-4">
      <Group title="Form">
        <TextField
          label="Form name"
          value={name}
          maxLength={NAME_MAX}
          onChange={onRename}
          hint="Only you see this."
        />
        <SelectField
          label="Layout"
          value={draft.layout}
          onChange={(v) => edit((d) => setLayout(d, v as Layout))}
        >
          {(Object.keys(LAYOUT_NAMES) as Layout[]).map((l) => (
            <option key={l} value={l}>
              {LAYOUT_NAMES[l]}
            </option>
          ))}
        </SelectField>
      </Group>

      {draft.layout === "sections" ? (
        <Group
          title="Sections"
          action={
            <Button
              size="xs"
              variant="outline"
              disabled={sections.length >= L.sections}
              onClick={() => edit(addSection)}
            >
              <PlusIcon aria-hidden /> Add section
            </Button>
          }
        >
          {sections.map((s, k) => (
            <div key={s.id} className="grid gap-2 rounded-xl bg-muted p-3">
              <TextField
                label={`Section ${k + 1} title`}
                value={s.title}
                maxLength={L.labelChars}
                onChange={(title) => edit((d) => replaceSection(d, { ...s, title }))}
              />
              <TextField
                label={`Section ${k + 1} description`}
                value={s.description ?? ""}
                placeholder="Optional"
                multiline
                maxLength={L.helpChars}
                onChange={(v) =>
                  edit((d) => replaceSection(d, { ...s, description: v === "" ? undefined : v }))
                }
              />
              <Button
                variant="ghost"
                size="xs"
                className="justify-self-start"
                disabled={sections.length <= 1}
                onClick={() => edit((d) => deleteSection(d, s.id))}
              >
                <Trash2Icon aria-hidden /> Delete section {k + 1}
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Pick each question's section in its settings. A deleted section's questions join the one
            before it.
          </p>
        </Group>
      ) : null}
    </div>
  );
}

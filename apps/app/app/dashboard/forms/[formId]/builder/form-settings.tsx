"use client";

import type { FormDefinition, Layout } from "@papertwig/core";
import {
  addEnding,
  addHiddenField,
  addSection,
  addVariable,
  deleteItem,
  deleteSection,
  renameItem,
  replaceEnding,
  replaceSection,
  replaceVariable,
  setLayout,
} from "@papertwig/core/form-edit";
import { isSafeId, FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { NAME_MAX } from "@papertwig/core/project-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import type { Edit } from "./builder";
import { Group, NumberField, SelectField, TextField } from "./controls";

const LAYOUT_NAMES: Record<Layout, string> = {
  single: "All questions on one page",
  steps: "One question at a time",
  sections: "Pages of questions (sections)",
};

export function FormSettings({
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
  const hidden = draft.hiddenFields ?? [];
  const vars = draft.variables ?? [];
  const endings = draft.endings ?? [];
  const taken = new Set([
    ...draft.questions.map((q) => q.id),
    ...hidden.map((h) => h.id),
    ...vars.map((v) => v.id),
  ]);

  return (
    <div className="grid gap-4">
      <h2 className="font-display text-lg font-bold">Form settings</h2>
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

      <Group
        title="Endings"
        action={
          <Button
            size="xs"
            variant="outline"
            disabled={endings.length >= L.endings}
            onClick={() => edit(addEnding)}
          >
            <PlusIcon aria-hidden /> Add ending
          </Button>
        }
      >
        {endings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No endings: people see a plain thank-you.</p>
        ) : (
          endings.map((e, k) => (
            <div key={e.id} className="grid gap-2 rounded-xl bg-muted p-3">
              <TextField
                label={`Ending ${k + 1} title`}
                value={e.title}
                maxLength={L.labelChars}
                onChange={(title) => edit((d) => replaceEnding(d, { ...e, title }))}
                hint={k === 0 ? "Shown when no rule picks another ending." : undefined}
              />
              <TextField
                label={`Ending ${k + 1} text`}
                value={e.body ?? ""}
                placeholder="Optional"
                multiline
                maxLength={L.helpChars}
                onChange={(v) =>
                  edit((d) => replaceEnding(d, { ...e, body: v === "" ? undefined : v }))
                }
                hint="Show a score with {{v:id}}."
              />
              <Button
                variant="ghost"
                size="xs"
                className="justify-self-start"
                onClick={() => edit((d) => deleteItem(d, { kind: "ending", id: e.id }))}
              >
                <Trash2Icon aria-hidden /> Delete ending {k + 1}
              </Button>
            </div>
          ))
        )}
      </Group>

      <Group
        title="Variables"
        action={
          <Button
            size="xs"
            variant="outline"
            disabled={vars.length >= L.variables}
            onClick={() => edit(addVariable)}
          >
            <PlusIcon aria-hidden /> Add variable
          </Button>
        }
      >
        {vars.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            A variable is a number rules can work out, such as a quiz score.
          </p>
        ) : (
          vars.map((v) => (
            <div key={v.id} className="grid gap-2 rounded-xl bg-muted p-3">
              <IdField
                label="Variable name"
                id={v.id}
                taken={taken}
                onRename={(to) => edit((d) => renameItem(d, { kind: "var", id: v.id }, to))}
              />
              <NumberField
                label={`${v.id}: starts at`}
                value={v.initial}
                onChange={(initial) =>
                  initial !== undefined && edit((d) => replaceVariable(d, { ...v, initial }))
                }
              />
              <Button
                variant="ghost"
                size="xs"
                className="justify-self-start"
                onClick={() => edit((d) => deleteItem(d, { kind: "var", id: v.id }))}
              >
                <Trash2Icon aria-hidden /> Delete {v.id}
              </Button>
            </div>
          ))
        )}
      </Group>

      <Group
        title="Hidden fields"
        action={
          <Button
            size="xs"
            variant="outline"
            disabled={hidden.length >= L.hiddenFields}
            onClick={() => edit(addHiddenField)}
          >
            <PlusIcon aria-hidden /> Add hidden field
          </Button>
        }
      >
        {hidden.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Values from the form's link, such as ?source=newsletter, kept with each response.
          </p>
        ) : (
          hidden.map((h) => (
            <div key={h.id} className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <IdField
                  label="Link name"
                  id={h.id}
                  taken={taken}
                  onRename={(to) => edit((d) => renameItem(d, { kind: "hidden", id: h.id }, to))}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete hidden field ${h.id}`}
                onClick={() => edit((d) => deleteItem(d, { kind: "hidden", id: h.id }))}
              >
                <Trash2Icon />
              </Button>
            </div>
          ))
        )}
      </Group>
    </div>
  );
}

/** Renames on blur or Enter; says why a name cannot be used. */
function IdField({
  label,
  id,
  taken,
  onRename,
}: {
  label: string;
  id: string;
  taken: ReadonlySet<string>;
  onRename: (to: string) => void;
}) {
  const inputId = useId();
  const [text, setText] = useState(id);
  const [seen, setSeen] = useState(id);
  if (id !== seen) {
    setSeen(id);
    setText(id);
  }
  const to = text.trim().toLowerCase();
  const error =
    to === id
      ? ""
      : !isSafeId(to)
        ? "Use 1 to 32 lower-case letters, digits, - or _."
        : taken.has(to)
          ? "That name is in use."
          : "";
  const commit = () => {
    if (to !== id && !error) onRename(to);
  };
  return (
    <div className="grid gap-2">
      <Label htmlFor={inputId}>{label}</Label>
      <Input
        id={inputId}
        value={text}
        maxLength={32}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
        }}
      />
      {error ? (
        <p id={`${inputId}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

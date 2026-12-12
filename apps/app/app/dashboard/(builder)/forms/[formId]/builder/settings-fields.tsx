"use client";

import type { FormDefinition } from "@papertwig/core";
import {
  addHiddenField,
  addVariable,
  deleteItem,
  renameItem,
  replaceVariable,
} from "@papertwig/core/form-edit";
import { isSafeId, FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId, useState } from "react";
import type { Edit } from "./builder";
import { Group, NumberField } from "./controls";

// Settings › Hidden fields & variables: values from the form's link, and numbers rules
// work out.
export function FieldSettings({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const hidden = draft.hiddenFields ?? [];
  const vars = draft.variables ?? [];
  const taken = new Set([
    ...draft.questions.map((q) => q.id),
    ...hidden.map((h) => h.id),
    ...vars.map((v) => v.id),
  ]);

  return (
    <div className="grid gap-4">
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

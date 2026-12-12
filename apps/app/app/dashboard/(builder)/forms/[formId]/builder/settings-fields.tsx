"use client";

import type { FormDefinition } from "@papertwig/core";
import {
  addHiddenField,
  addVariable,
  deleteItem,
  renameItem,
  replaceVariable,
  usesOf,
} from "@papertwig/core/form-edit";
import { isSafeId, FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { CheckIcon, CopyIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type * as React from "react";
import { useId, useState } from "react";
import type { Edit } from "./builder";

const th = "px-5 py-2.5 text-left text-xs font-medium text-subtle-foreground";
const td = "px-5 py-2 align-middle";
const chip =
  "inline-flex h-[22px] items-center rounded-[5px] bg-muted px-1.5 font-mono text-xs text-muted-foreground";

// Settings › Hidden fields & variables (owner's builder mockups): two tables. Hidden fields
// are values from the form's link, kept with each response; variables are numbers rules
// work out, such as a quiz score.
export function FieldSettings({
  draft,
  edit,
  url,
}: {
  draft: FormDefinition;
  edit: Edit;
  /** The form's public address, for each hidden field's link. */
  url: string;
}) {
  const hidden = draft.hiddenFields ?? [];
  const vars = draft.variables ?? [];
  const taken = new Set([
    ...draft.questions.map((q) => q.id),
    ...hidden.map((h) => h.id),
    ...vars.map((v) => v.id),
  ]);
  const add = (label: string, disabled: boolean, onClick: () => void) => (
    <Button
      size="sm"
      variant="outline"
      aria-label={label}
      className="h-[30px] bg-card px-2.5 text-[0.8125rem]"
      disabled={disabled}
      onClick={onClick}
    >
      <PlusIcon aria-hidden /> Add
    </Button>
  );
  return (
    <>
      <Table
        title="Hidden fields"
        action={add("Add hidden field", hidden.length >= L.hiddenFields, () =>
          edit(addHiddenField),
        )}
        head={["Name", "Link", ""]}
        empty="Values from the form's link, such as ?source=newsletter, kept with each response."
      >
        {hidden.map((h) => (
          <tr key={h.id} className="border-t border-border">
            <td className={td}>
              <IdField
                label="Hidden field name"
                id={h.id}
                taken={taken}
                onRename={(to) => edit((d) => renameItem(d, { kind: "hidden", id: h.id }, to))}
              />
            </td>
            <td className={`${td} font-mono text-[0.78rem] text-muted-foreground`}>
              <span className="inline-flex items-center gap-1">
                …/{url.split("/").pop()}?{h.id}=
                <CopyButton text={`${url}?${h.id}=`} label={`Copy the link for ${h.id}`} />
              </span>
            </td>
            <td className={`${td} w-12 pr-3`}>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground"
                aria-label={`Delete hidden field ${h.id}`}
                onClick={() => edit((d) => deleteItem(d, { kind: "hidden", id: h.id }))}
              >
                <Trash2Icon aria-hidden className="size-3.5" />
              </Button>
            </td>
          </tr>
        ))}
      </Table>
      <Table
        title="Variables"
        action={add("Add variable", vars.length >= L.variables, () => edit(addVariable))}
        head={["Name", "Starts at", "Used in", ""]}
        empty="A variable is a number rules can work out, such as a quiz score."
      >
        {vars.map((v) => {
          const uses = usesOf(draft, { kind: "var", id: v.id });
          return (
            <tr key={v.id} className="border-t border-border">
              <td className={td}>
                <IdField
                  label="Variable name"
                  id={v.id}
                  taken={taken}
                  onRename={(to) => edit((d) => renameItem(d, { kind: "var", id: v.id }, to))}
                />
              </td>
              <td className={td}>
                <StartsAt
                  label={`${v.id}: starts at`}
                  value={v.initial}
                  onChange={(initial) => edit((d) => replaceVariable(d, { ...v, initial }))}
                />
              </td>
              <td className={td}>
                {uses.length === 0 ? (
                  <span className="text-subtle-foreground">—</span>
                ) : (
                  <span className="flex flex-wrap gap-1">
                    {uses.map((u) => (
                      <span key={u} className={chip}>
                        {u}
                      </span>
                    ))}
                  </span>
                )}
              </td>
              <td className={`${td} w-12 pr-3`}>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground"
                  aria-label={`Delete ${v.id}`}
                  onClick={() => edit((d) => deleteItem(d, { kind: "var", id: v.id }))}
                >
                  <Trash2Icon aria-hidden className="size-3.5" />
                </Button>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

function Table({
  title,
  action,
  head,
  empty,
  children,
}: {
  title: string;
  action: React.ReactNode;
  head: string[];
  empty: string;
  children: React.ReactNode[];
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2.5">
      <div className="flex items-center">
        <h3 id={id} className="text-[0.9375rem] font-semibold">
          {title}
        </h3>
        <div className="ml-auto">{action}</div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {children.length === 0 ? (
          <p className="px-5 py-4 text-[0.8125rem] text-muted-foreground">{empty}</p>
        ) : (
          <table className="w-full border-collapse text-[0.8125rem]">
            <thead>
              <tr>
                {head.map((h, k) => (
                  <th key={h || k} scope="col" className={th}>
                    {h ? h : <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{children}</tbody>
          </table>
        )}
      </div>
    </section>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={done ? "Copied" : label}
      title={done ? "Copied" : "Copy"}
      className="text-muted-foreground"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? (
        <CheckIcon aria-hidden className="size-3.5" />
      ) : (
        <CopyIcon aria-hidden className="size-3.5" />
      )}
    </Button>
  );
}

/** A variable's starting value: a small number box that ignores what is not a number. */
function StartsAt({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  return (
    <Input
      type="number"
      aria-label={label}
      value={text}
      className="h-[30px] w-20 border-input/50 px-2 text-[0.8125rem] md:text-[0.8125rem]"
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(n);
      }}
    />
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
    <div className="grid gap-1">
      <Label htmlFor={inputId} className="sr-only">
        {label}
      </Label>
      <Input
        id={inputId}
        value={text}
        className="h-[30px] w-40 border-input/50 px-2 font-mono text-[0.78rem] font-semibold md:text-[0.78rem]"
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
        <p id={`${inputId}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

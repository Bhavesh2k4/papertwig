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
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon, CheckIcon, CopyIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type * as React from "react";
import { useId, useState } from "react";
import type { Edit } from "./builder";
import { HelpTip } from "./controls";
import { itemGoes } from "./delete-words";
import { AskDelete } from "./row-menu";

const mono = "font-mono text-[0.78rem]";
const lit = "rounded-[3px] bg-accent px-1 py-0.5 text-accent-foreground";

/** "Question 2", "Ending 1": where a variable is used, as the builder numbers them. */
function placesOf(draft: FormDefinition, id: string): string[] {
  return usesOf(draft, { kind: "var", id }).map((use) => {
    const i = draft.questions.findIndex((q) => q.id === use);
    return i === -1 ? use.replace("ending", "Ending") : `Question ${i + 1}`;
  });
}

// Settings › Hidden fields & variables (owner's pick, 2026-12-25): two sides, each with a small
// worked example over its own list. A hidden field is a value in the form's link, kept with the
// response: type one to get the link to share (the value itself is not saved). A variable is a
// number the Logic tab changes, such as a quiz score; it is kept with the response too.
export function FieldSettings({
  draft,
  edit,
  url,
  onLogic,
}: {
  draft: FormDefinition;
  edit: Edit;
  /** The form's public address, for each hidden field's link. */
  url: string;
  /** Opens the Logic tab, where variables change. */
  onLogic: () => void;
}) {
  const hidden = draft.hiddenFields ?? [];
  const vars = draft.variables ?? [];
  const taken = new Set([...draft.questions, ...hidden, ...vars].map((x) => x.id));
  // The one being deleted, while rules or text use it; ids are unique over both lists.
  const [asking, setAsking] = useState<string | null>(null);
  const deleting = (kind: "hidden" | "var", id: string) => {
    const uses = usesOf(draft, { kind, id }).length;
    const drop = () => {
      setAsking(null);
      edit((d) => deleteItem(d, { kind, id }));
    };
    return {
      onDelete: () => (uses ? setAsking(id) : drop()),
      ask:
        asking === id && uses ? (
          <AskDelete
            text={itemGoes(draft, { kind, id }, uses)}
            onDelete={drop}
            onKeep={() => setAsking(null)}
          />
        ) : null,
    };
  };
  return (
    <div className="grid overflow-hidden rounded-sm border border-border bg-card @3xl:grid-cols-2 @3xl:grid-rows-[auto_auto_auto]">
      <Side
        title="Hidden fields"
        add="Add hidden field"
        full={hidden.length >= L.hiddenFields}
        onAdd={() => edit(addHiddenField)}
        help="Filled in from the link, not by the visitor. Shows where a response came from, for example."
        example={
          <>
            <span className={mono}>
              …?<b className={lit}>source=twitter</b>
            </span>
            <Arrow />
            <span>
              Response: <b className="font-medium">source</b> twitter
            </span>
          </>
        }
      >
        {hidden.map((h, i) => (
          <HiddenRow
            // By place, so the value typed stays through a rename.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            key={i}
            id={h.id}
            taken={taken}
            url={url}
            onRename={(to) => edit((d) => renameItem(d, { kind: "hidden", id: h.id }, to))}
            {...deleting("hidden", h.id)}
          />
        ))}
      </Side>
      <Side
        title="Variables"
        add="Add variable"
        full={vars.length >= L.variables}
        onAdd={() => edit(addVariable)}
        help="A number the answers add up to, such as a quiz score."
        example={
          <>
            <span>
              <b className="font-medium">score</b> 0
            </span>
            <Arrow />
            <span>
              Right answer <b className={lit}>+10</b>
            </span>
            <Arrow />
            <span>“You got 10 points”</span>
          </>
        }
      >
        {vars.map((v) => {
          const places = placesOf(draft, v.id);
          const { onDelete, ask } = deleting("var", v.id);
          return (
            <li key={v.id} className={row}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 @3xl:max-w-40">
                  <IdField
                    label="Variable name"
                    id={v.id}
                    taken={taken}
                    onRename={(to) => edit((d) => renameItem(d, { kind: "var", id: v.id }, to))}
                  />
                </div>
                <span className="text-[0.8125rem] leading-[30px] whitespace-nowrap text-muted-foreground">
                  starts at
                </span>
                <StartsAt
                  label={`${v.id}: starts at`}
                  value={v.initial}
                  onChange={(initial) => edit((d) => replaceVariable(d, { ...v, initial }))}
                />
                <div className="ml-auto">
                  <Bin label={`Delete variable ${v.id}`} onClick={onDelete} />
                </div>
              </div>
              {ask}
              <p className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-muted-foreground">
                {places.length > 0 ? `Used in ${places.join(", ")}` : "Not used yet"}
                <button
                  type="button"
                  onClick={onLogic}
                  className="rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                >
                  {places.length > 0 ? "Open Logic" : "Add a rule"}
                </button>
              </p>
            </li>
          );
        })}
      </Side>
    </div>
  );
}

const row = "grid gap-2 border-border px-5 py-3.5 not-last:border-b";

/** One half: its name, what it is for, and Add; an example; then its list. */
function Side(props: {
  title: string;
  add: string;
  full: boolean;
  onAdd: () => void;
  help: string;
  example: React.ReactNode;
  children: React.ReactNode[];
}) {
  const id = useId();
  return (
    // The rows are shared, so the two lists start level when one example takes two lines.
    <section
      aria-labelledby={id}
      className="border-border not-first:border-t @3xl:row-span-3 @3xl:grid @3xl:grid-rows-subgrid @3xl:not-first:border-t-0 @3xl:not-first:border-l"
    >
      <div className="flex min-h-12 items-center justify-between border-b border-border bg-background py-1.5 pr-3 pl-5">
        <div className="flex items-center gap-1.5">
          <h3 id={id} className="text-sm font-semibold">
            {props.title}
          </h3>
          <HelpTip label={props.title}>{props.help}</HelpTip>
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-label={props.add}
          className="px-2 text-[0.8125rem]"
          disabled={props.full}
          onClick={props.onAdd}
        >
          <PlusIcon aria-hidden /> Add
        </Button>
      </div>
      <div className="flex flex-wrap content-start items-center gap-2 px-5 py-4 text-[0.8125rem]">
        {props.example}
      </div>
      {props.children.length > 0 ? (
        <ul className="border-t border-border">{props.children}</ul>
      ) : null}
    </section>
  );
}

const Arrow = () => (
  <ArrowRightIcon aria-label="then" className="size-3.5 shrink-0 text-subtle-foreground" />
);

function HiddenRow({
  id,
  taken,
  url,
  onRename,
  onDelete,
  ask,
}: {
  id: string;
  taken: ReadonlySet<string>;
  url: string;
  onRename: (to: string) => void;
  onDelete: () => void;
  /** Asks before it goes, once Delete is pressed. */
  ask: React.ReactNode;
}) {
  const [value, setValue] = useState("");
  const typed = value.trim();
  const link = `${url}?${id}=${encodeURIComponent(typed)}`;
  return (
    <li className={row}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-start gap-2">
        <IdField label="Hidden field name" id={id} taken={taken} onRename={onRename} />
        <span className="leading-[30px] text-muted-foreground">=</span>
        <Input
          aria-label={`Value of ${id} for the link`}
          value={value}
          placeholder="value"
          maxLength={L.hiddenChars}
          className={cn(mono, "h-[30px] border-input/50 px-2 md:text-[0.78rem]")}
          onChange={(e) => setValue(e.target.value)}
        />
        <Bin label={`Delete hidden field ${id}`} onClick={onDelete} />
      </div>
      {ask}
      <div className="flex min-h-6 min-w-0 items-center gap-1">
        <span className={cn(mono, "truncate text-muted-foreground")} title={link}>
          {link.replace(/^https?:\/\//, "")}
          {typed ? "" : "…"}
        </span>
        {typed ? <CopyButton text={link} label={`Copy the link for ${id}`} /> : null}
      </div>
    </li>
  );
}

function Bin({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title="Delete"
      className="text-muted-foreground"
      onClick={onClick}
    >
      <Trash2Icon aria-hidden />
    </Button>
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
export function IdField({
  label,
  id,
  taken,
  onRename,
  className,
}: {
  label: string;
  id: string;
  taken: ReadonlySet<string>;
  onRename: (to: string) => void;
  className?: string;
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
        className={cn(
          "h-[30px] w-full border-input/50 px-2 font-mono text-[0.78rem] font-semibold md:text-[0.78rem]",
          className,
        )}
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

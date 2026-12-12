"use client";

import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Switch } from "@papertwig/ui/components/switch";
import { Textarea } from "@papertwig/ui/components/textarea";
import type * as React from "react";
import { useId, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";

// Small labelled controls for the builder's settings. Every control has a visible label
// tied to it; hints go in aria-describedby.

function Hint({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-xs text-muted-foreground">
      {children}
    </p>
  );
}

export function TextField({
  label,
  value,
  onChange,
  maxLength,
  hint,
  multiline,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  hint?: React.ReactNode;
  multiline?: boolean;
  placeholder?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const props = {
    id,
    value,
    maxLength,
    placeholder,
    "aria-describedby": hint ? hintId : undefined,
    "aria-invalid": value.trim() === "" && !placeholder ? true : undefined,
  };
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...props} className="min-h-16" onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input {...props} onChange={(e) => onChange(e.target.value)} />
      )}
      {hint ? <Hint id={hintId}>{hint}</Hint> : null}
    </div>
  );
}

/**
 * A number box that lets people type freely ("-", "1.") and passes on a number only when
 * the text is one; empty means none (undefined) when `optional`.
 */
export function NumberField({
  label,
  value,
  onChange,
  optional,
  hint,
  min,
  max,
  step,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  optional?: boolean;
  hint?: React.ReactNode;
  min?: number;
  max?: number;
  step?: number | "any";
}) {
  const id = useId();
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [seen, setSeen] = useState(value);
  // Follow outside changes (another control, a reset) without fighting the typing.
  if (value !== seen) {
    setSeen(value);
    if (Number(text) !== value) setText(value === undefined ? "" : String(value));
  }
  const bad = text.trim() === "" ? !optional : !Number.isFinite(Number(text));
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step ?? "any"}
        aria-invalid={bad ? true : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          if (t.trim() === "") {
            if (optional) onChange(undefined);
            return;
          }
          const n = Number(t);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
    </div>
  );
}

export function SwitchField({
  label,
  checked,
  onChange,
  hint,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: React.ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={(c) => onChange(c)}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
      </div>
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
    </div>
  );
}

export function SelectField({
  label,
  value,
  onChange,
  children,
  hint,
  hideLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  hint?: React.ReactNode;
  /** Keeps the label for screen readers only, for selects in a row with a visible heading. */
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </Label>
      <NativeSelect
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
      >
        {children}
      </NativeSelect>
      {hint ? <Hint id={`${id}-hint`}>{hint}</Hint> : null}
    </div>
  );
}

/** A titled group of settings: a region named by its heading. */
export function Group({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="grid gap-3 rounded-xl border border-border bg-card p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={id} className="text-sm font-bold">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

"use client";

import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, XIcon } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";

// The Logic panel's controls: selects and boxes that sit in a line
// ("[This answer] [at least] [4]"), each with a hidden
// label that names its rule and place, so a screen reader hears "Rule 1, condition 2:
// check". Keyboard and screen-reader behaviour come from native selects and Base UI menus.

const box = "h-9 rounded-sm border-input/50 bg-card px-2.5 text-sm md:text-sm pointer-coarse:h-11";

/** A compact native select; `grow` lets it take the rest of the line. */
export function CompactSelect({
  label,
  value,
  onChange,
  children,
  grow,
  className,
  invalid,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  grow?: boolean;
  className?: string;
  invalid?: boolean;
}) {
  return (
    <NativeSelect
      aria-label={label}
      value={value}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value)}
      compact="fit"
      className={cn(grow ? "min-w-0 flex-1" : "w-fit max-w-full", className)}
    >
      {children}
    </NativeSelect>
  );
}

/** A number box that lets people type freely ("-", "1.") and passes on numbers only. */
export function CompactNumber({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  className?: string;
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  const [seen, setSeen] = useState(value);
  // Follow outside changes (a reset, another control) without fighting the typing.
  if (value !== seen) {
    setSeen(value);
    if (Number(text) !== value) setText(value === undefined ? "" : String(value));
  }
  const bad = text.trim() === "" || !Number.isFinite(Number(text));
  return (
    <Input
      type="number"
      inputMode="decimal"
      step="any"
      aria-label={label}
      value={text}
      aria-invalid={bad || undefined}
      className={cn(box, "w-20 shrink-0", className)}
      onBlur={() => {
        if (bad && value !== undefined) setText(String(value));
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() === "") return onChange(undefined);
        const n = Number(t);
        if (Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function CompactText({
  label,
  value,
  onChange,
  type = "text",
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "date";
  maxLength: number;
}) {
  return (
    <Input
      type={type}
      aria-label={label}
      value={value}
      maxLength={maxLength}
      aria-invalid={value.trim() === "" || undefined}
      className={cn(box, type === "date" ? "w-40" : "w-44", "min-w-0 shrink")}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** The "and | or" switch between a rule's conditions. */
export function AndOr({
  label,
  value,
  onChange,
}: {
  label: string;
  value: "all" | "any";
  onChange: (value: "all" | "any") => void;
}) {
  const option = (v: "all" | "any", text: string) => (
    <button
      type="button"
      aria-pressed={value === v}
      onClick={() => onChange(v)}
      className="px-2.5 py-1 text-muted-foreground outline-none aria-pressed:bg-muted aria-pressed:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:py-2"
    >
      {text}
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: two pressed-state buttons read better here than a fieldset of radios, and keep the mockup's look
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-fit overflow-hidden rounded-sm border border-border bg-card text-[0.8125rem] font-medium"
    >
      {option("all", "and")}
      {option("any", "or")}
    </div>
  );
}

/** "+ Else if", "+ Only if": a text button with a plus. */
export function AddLink({
  children,
  label,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-8 w-fit items-center gap-1.5 rounded-sm text-sm font-medium outline-none hover:underline hover:underline-offset-4 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
    >
      <PlusIcon aria-hidden className="size-4" />
      {children}
    </button>
  );
}

/** The small × that removes a rule, a condition or a calculation; or another small icon. */
export function RemoveButton({
  label,
  onClick,
  icon = <XIcon aria-hidden />,
  className,
}: {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn("size-7 shrink-0 text-muted-foreground pointer-coarse:size-11", className)}
    >
      {icon}
    </Button>
  );
}

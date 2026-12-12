"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import { ChevronDownIcon, PlusIcon, XIcon } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";

// The Logic panel's small controls (owner's Logic mockups): 30px selects and boxes that
// sit in a line ("Go to [5 Anything else…] when [is] [A friend]"), each with a hidden
// label that names its rule and place, so a screen reader hears "Rule 1, condition 2:
// check". Keyboard and screen-reader behaviour come from native selects and Base UI menus.

const box =
  "h-[30px] rounded-[7px] border-input/50 bg-card px-2 text-[0.78125rem] md:text-[0.78125rem] pointer-coarse:h-11";

/** "Go to", "when", "Also": the bold word at the start of a rule's line. */
export function Keyword({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("w-11 shrink-0 text-[0.78125rem] font-semibold", className)}>
      {children}
    </span>
  );
}

/** A compact native select; `grow` lets it take the rest of the line. */
export function CompactSelect({
  label,
  value,
  onChange,
  children,
  grow,
  className,
  invalid,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  grow?: boolean;
  className?: string;
  invalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <NativeSelect
      aria-label={label}
      value={value}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value)}
      compact="xs"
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
      className={cn(box, "w-[68px] shrink-0", className)}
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
      className={cn(box, "w-[104px] min-w-0 shrink")}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Picks options of a choice question: a select-like button with a checklist menu. */
export function OptionPicker({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.label);
  const text = names.length ? names.join(", ") : "Pick options";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${label}: ${text}`}
        aria-invalid={names.length === 0 || undefined}
        className={cn(
          "inline-flex h-[30px] max-w-[11rem] min-w-0 items-center gap-1.5 rounded-[7px] border border-input/50 bg-card px-2 text-left text-[0.78125rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive pointer-coarse:h-11",
          names.length === 0 && "text-subtle-foreground",
        )}
      >
        <span className="truncate">{text}</span>
        <ChevronDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.id}
            checked={value.includes(o.id)}
            onCheckedChange={(on) =>
              onChange(on ? [...value, o.id] : value.filter((id) => id !== o.id))
            }
          >
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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
      className="px-2 py-0.5 text-subtle-foreground outline-none aria-pressed:bg-muted aria-pressed:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:py-2"
    >
      {text}
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: two pressed-state buttons read better here than a fieldset of radios, and keep the mockup's look
    <div
      role="group"
      aria-label={label}
      className="inline-flex w-fit overflow-hidden rounded-md border border-border text-[0.6875rem] font-semibold"
    >
      {option("all", "and")}
      {option("any", "or")}
    </div>
  );
}

/** "+ Condition", "+ Calculation": a bold text button with a plus. */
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
      className="inline-flex w-fit items-center gap-1.5 rounded text-[0.78125rem] font-semibold outline-none hover:underline hover:underline-offset-3 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 pointer-coarse:min-h-11"
    >
      <PlusIcon aria-hidden className="size-3.5" strokeWidth={2.25} />
      {children}
    </button>
  );
}

/** The small × that removes a condition or a calculation. */
export function RemoveButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="size-6 shrink-0 text-subtle-foreground pointer-coarse:size-11"
    >
      <XIcon aria-hidden />
    </Button>
  );
}

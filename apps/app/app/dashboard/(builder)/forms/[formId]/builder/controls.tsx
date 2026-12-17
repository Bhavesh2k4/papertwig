"use client";

import { lowestPlanWith, type PaidFeature } from "@papertwig/core/plans";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Switch } from "@papertwig/ui/components/switch";
import { Textarea } from "@papertwig/ui/components/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@papertwig/ui/components/tooltip";
import { cn } from "@papertwig/ui/lib/utils";
import type * as React from "react";
import { useId, useState } from "react";
import { NativeSelect } from "../../../../(app)/forms/native-select";

// Small labelled controls for the builder's panels (owner's builder mockups): rows at
// least 36px tall with the label on the left and the control on the right, 13px text, flat
// switches, and explanations in a (?) tooltip rather than a paragraph. Every control has a
// visible label tied to it; the explanation is also its accessible description.

const field = "h-8 rounded-lg border-input/50 bg-card px-2.5 text-[0.8125rem] md:text-[0.8125rem]";
const row = "flex min-h-9 items-center justify-between gap-3 text-[0.8125rem] max-md:min-h-11";
/** The small grey heading over a control or a section ("Question type", "Logic"). */
export const panelLabel = "text-xs font-semibold text-subtle-foreground";

/** The (?) after a label: hover or focus shows the explanation. */
export function HelpTip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        aria-label={`About ${label}`}
        className="inline-flex size-[15px] shrink-0 cursor-help items-center justify-center rounded-full border-[1.3px] border-input/70 text-[10px] font-bold text-subtle-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        ?
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-60 text-left leading-snug">
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

/** The black tag on a setting a paid plan unlocks: the lowest plan with it, or "Pro". */
export function PlanTag({ feature, name }: { feature?: PaidFeature; name?: string }) {
  return (
    <span className="inline-flex h-[17px] shrink-0 items-center rounded-[5px] bg-foreground px-1.5 text-[10px] font-bold tracking-[0.04em] text-card uppercase">
      {name ?? (feature ? lowestPlanWith(feature).name : "Pro")}
    </span>
  );
}

/** A label with its tag and (?) tooltip; the tooltip text is also read as a description. */
function RowLabel({
  id,
  label,
  hint,
  tag,
  className,
}: {
  id: string;
  label: string;
  hint?: React.ReactNode;
  tag?: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <Label htmlFor={id} className="text-[0.8125rem] font-normal">
        {label}
      </Label>
      {tag}
      {hint ? (
        <>
          <HelpTip label={label}>{hint}</HelpTip>
          <span id={`${id}-hint`} className="sr-only">
            {hint}
          </span>
        </>
      ) : null}
    </span>
  );
}

function Problem({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="text-xs font-medium text-destructive">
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
  error,
  multiline,
  placeholder,
  inline,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  /** An explanation, shown in a (?) tooltip. */
  hint?: React.ReactNode;
  /** What is wrong with the value, shown under it. */
  error?: React.ReactNode;
  multiline?: boolean;
  placeholder?: string;
  /** Label on the left, a box on the right: 120px, or 300px when "wide". */
  inline?: boolean | "wide";
}) {
  const id = useId();
  const describedBy =
    [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  const props = {
    id,
    value,
    maxLength,
    placeholder,
    "aria-describedby": describedBy,
    "aria-invalid": error || (value.trim() === "" && !placeholder) ? true : undefined,
  };
  const box = multiline ? (
    <Textarea
      {...props}
      className="min-h-16 rounded-lg border-input/50 px-2.5 py-2 text-[0.8125rem] md:text-[0.8125rem]"
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <Input
      {...props}
      className={cn(
        field,
        inline === "wide" ? "h-9 w-[300px] max-w-[55%] shrink-0" : inline && "w-[120px] shrink-0",
      )}
      onChange={(e) => onChange(e.target.value)}
    />
  );
  return (
    <div className="grid gap-1.5">
      {inline ? (
        <div className={row}>
          <RowLabel id={id} label={label} hint={hint} />
          {box}
        </div>
      ) : (
        <>
          <RowLabel id={id} label={label} hint={hint} />
          {box}
        </>
      )}
      {error ? <Problem id={`${id}-error`}>{error}</Problem> : null}
    </div>
  );
}

/**
 * A number box that lets people type freely ("-", "1.") and passes on a number only when
 * the text is one; empty means none (undefined) when `optional`. Label left, box right.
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
    <div className={row}>
      <RowLabel id={id} label={label} hint={hint} />
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step ?? "any"}
        placeholder={optional ? "None" : undefined}
        aria-invalid={bad ? true : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(field, "w-[120px] shrink-0")}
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
    </div>
  );
}

export function SwitchField({
  label,
  checked,
  onChange,
  hint,
  disabled,
  tag,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: React.ReactNode;
  disabled?: boolean;
  /** A plan tag after the label. */
  tag?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={row}>
      <RowLabel id={id} label={label} hint={hint} tag={tag} />
      <Switch
        id={id}
        size="xs"
        checked={checked}
        disabled={disabled}
        onCheckedChange={(c) => onChange(c)}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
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
  /** Keeps the label for screen readers only; the select takes the whole width. */
  hideLabel?: boolean;
}) {
  const id = useId();
  const select = (
    <NativeSelect
      id={id}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-describedby={hint ? `${id}-hint` : undefined}
      className={hideLabel ? undefined : "w-[140px] shrink-0"}
      compact
    >
      {children}
    </NativeSelect>
  );
  if (hideLabel) {
    return (
      <div className="grid min-w-0">
        <Label htmlFor={id} className="sr-only">
          {label}
        </Label>
        {select}
      </div>
    );
  }
  return (
    <div className={row}>
      <RowLabel id={id} label={label} hint={hint} />
      {select}
    </div>
  );
}

/**
 * A section of a panel: a rule above, 16px inside, an optional small heading (which then
 * names the region) with an action on its right.
 */
export function Group({
  title,
  children,
  action,
}: {
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      className="grid gap-1 border-t border-border p-4 first:border-t-0"
    >
      {title ? (
        <div className="mb-1 flex min-h-6 items-center justify-between gap-2">
          <h3 id={id} className={panelLabel}>
            {title}
          </h3>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * A titled white card of settings rows (the Settings tab, owner's builder mockups): each
 * control a row at least 56px tall with a rule between, labels at 14px.
 */
export function SettingsCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2.5">
      <div className="flex min-h-[30px] items-center gap-3">
        <h3 id={id} className="text-[0.9375rem] font-semibold">
          {title}
        </h3>
        {action ? <div className="ml-auto flex items-center gap-2">{action}</div> : null}
      </div>
      <div className="rounded-xl border border-border bg-card *:min-h-14 *:border-t *:border-border *:px-5 *:py-2.5 *:first:border-t-0 [&_label]:text-sm">
        {children}
      </div>
    </section>
  );
}

/** Two columns with a rule between (the panel on tablets, owner's mockups). */
export function Split({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="grid grid-cols-2">
      <div className="border-r border-border pt-3">{left}</div>
      <div>{right}</div>
    </div>
  );
}

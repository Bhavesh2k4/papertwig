"use client";

// The Design panel's own controls: a colour, a choice between a few drawn options, a font, and a
// theme shown as the form would wear it.

import {
  COLOUR_PROBLEM,
  FORM_FONT_KEYS,
  FORM_FONTS,
  type FormFont,
  type FormTheme,
  HEX_COLOUR,
} from "@papertwig/core/form-theme";
import { Input } from "@papertwig/ui/components/input";
import { themeStyleOf } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { SelectField } from "./controls";

const row = "flex min-h-9 items-center justify-between gap-3 text-[0.8125rem] max-md:min-h-11";

/**
 * A colour: the browser's picker and the same colour as text (#rrggbb), each changing the
 * other. Typed text is saved once it is a full colour.
 */
export function ColourField({
  label,
  value,
  shown,
  adjusted,
  onChange,
  onClear,
}: {
  label: string;
  value: string | undefined;
  /** What the form draws: the default, worked out from the others, or this one adjusted. */
  shown: string;
  adjusted?: boolean;
  onChange: (value: string) => void;
  /** Back to the colour worked out for it; left out where there is none. */
  onClear?: () => void;
}) {
  const id = useId();
  const colour = value ?? shown;
  const [typed, setTyped] = useState<string | null>(null);
  const normal = (t: string) => {
    const s = t.trim().toLowerCase();
    return s.startsWith("#") ? s : `#${s}`;
  };
  const invalid = typed !== null && !HEX_COLOUR.test(normal(typed));
  const note = invalid
    ? COLOUR_PROBLEM
    : adjusted
      ? `Shown as ${shown}, so it stays easy to read.`
      : null;
  return (
    <div>
      <div className={row}>
        <label htmlFor={`${id}-text`}>{label}</label>
        <span className="flex items-center gap-1.5">
          {onClear && value ? (
            <button
              type="button"
              aria-label={`${label}: back to automatic`}
              onClick={onClear}
              className="rounded-sm px-1 text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              Reset
            </button>
          ) : null}
          <span className="flex h-8 items-center rounded-sm border border-input/50 bg-card focus-within:border-ring">
            <input
              type="color"
              aria-label={`${label} colour picker`}
              value={colour}
              onChange={(e) => {
                setTyped(null);
                onChange(e.target.value.toLowerCase());
              }}
              className="ml-1 size-6 cursor-pointer rounded-sm border-0 bg-transparent p-0 outline-none focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-color-swatch]:rounded-[3px] [&::-webkit-color-swatch]:border-border [&::-webkit-color-swatch-wrapper]:p-0"
            />
            <Input
              id={`${id}-text`}
              value={typed ?? colour}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              aria-invalid={invalid || undefined}
              aria-describedby={note ? `${id}-note` : undefined}
              className={cn(
                "h-full w-[4.75rem] border-0 bg-transparent px-1.5 text-[0.8125rem] tabular-nums shadow-none focus-visible:ring-0 md:text-[0.8125rem]",
                !value && "text-muted-foreground",
              )}
              onChange={(e) => {
                setTyped(e.target.value);
                const next = normal(e.target.value);
                if (HEX_COLOUR.test(next)) onChange(next);
              }}
              onBlur={() => {
                if (!invalid) setTyped(null);
              }}
            />
          </span>
        </span>
      </div>
      {note ? (
        <p
          id={`${id}-note`}
          role={invalid ? undefined : "status"}
          className={cn("pb-1 text-xs", invalid ? "text-destructive" : "text-muted-foreground")}
        >
          {note}
        </p>
      ) : null}
    </div>
  );
}

export type ChoiceOption<T> = { value: T; label: string; drawing?: ReactNode };

/** One of two or three: joined boxes, each with its drawing or its word. */
export function Choice<T extends string | undefined>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <fieldset className={cn(row, "m-0 border-0 p-0")}>
      <legend className="float-left contents">{label}</legend>
      <div className="flex shrink-0 rounded-sm border border-border bg-card p-0.5">
        {options.map((o) => (
          <label
            key={o.label}
            title={o.label}
            className="relative grid h-7 min-w-9 cursor-pointer place-items-center rounded-[3px] px-2 text-xs text-muted-foreground hover:text-foreground has-checked:bg-muted has-checked:font-medium has-checked:text-foreground has-focus-visible:outline-2 has-focus-visible:outline-ring max-md:h-9"
          >
            <input
              type="radio"
              name={id}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
            />
            {o.drawing ? (
              <>
                {o.drawing}
                <span className="sr-only">{o.label}</span>
              </>
            ) : (
              o.label
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function FontField({
  label,
  value,
  same,
  onChange,
}: {
  label: string;
  value: FormFont | undefined;
  /** What no choice means, where it is not Inter. */
  same?: string;
  onChange: (value: FormFont | undefined) => void;
}) {
  return (
    <SelectField
      label={label}
      value={value ?? (same ? "" : "inter")}
      onChange={(v) => onChange(v === "" || (v === "inter" && !same) ? undefined : (v as FormFont))}
    >
      {same ? <option value="">{same}</option> : null}
      {FORM_FONT_KEYS.map((key) => (
        <option key={key} value={key}>
          {FORM_FONTS[key].name}
        </option>
      ))}
    </SelectField>
  );
}

/** A ready-made theme: a radio drawn as a small page wearing it. */
export function ThemeTile({
  name,
  label,
  look,
  checked,
  onPick,
}: {
  name: string;
  label: string;
  look: FormTheme;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <label className="relative grid cursor-pointer gap-1">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onPick}
        className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
      />
      <span
        aria-hidden
        className="overflow-hidden rounded-sm border border-border peer-checked:border-foreground peer-checked:ring-1 peer-checked:ring-foreground peer-hover:border-input peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring"
      >
        <span
          style={themeStyleOf(look)}
          className="customer-look flex h-14 items-center justify-between bg-card px-2.5"
        >
          <span className="text-xl leading-none font-semibold text-question [font-family:var(--heading-font,inherit)]">
            Aa
          </span>
          <span
            className={cn(
              "h-3.5 w-6",
              { sharp: "rounded-none", soft: "rounded-[3px]", round: "rounded-full" }[
                look.corners ?? "soft"
              ],
              look.buttonStyle === "outline" ? "border-[1.5px] border-button-ink" : "bg-primary",
            )}
          />
        </span>
      </span>
      <span className="flex items-center gap-1 text-xs">
        <span className="truncate">{label}</span>
        {checked ? <CheckIcon aria-hidden className="size-3 shrink-0" /> : null}
      </span>
    </label>
  );
}

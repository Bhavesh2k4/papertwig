"use client";

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import {
  buttonAdjusted,
  COLOUR_PROBLEM,
  FORM_FONT_KEYS,
  FORM_FONTS,
  type FormFont,
  type FormTheme,
  HEX_COLOUR,
  THEME_DEFAULTS,
  THEME_PRESETS,
} from "@papertwig/core/form-theme";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon } from "lucide-react";
import { useId, useState } from "react";
import type { Edit } from "./builder";
import { Group, HelpTip, SelectField } from "./controls";
import { UploadRow } from "./picture-slot";

// The Build tab's Design panel (Phase 5 slice 6): a preset, the background and button
// colours, a font and a logo, free on every plan. Every other colour (text, quiet text,
// edges, the error red) is worked out so it stays readable (core form-theme.ts). Saved with
// the draft and live from the next publish, like the questions; the preview shows it now.
export function DesignSettings({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const theme = settingsOf(draft).theme;
  // Patches the theme as it is in the latest draft, so quick edits never undo each other.
  const set = (patch: Partial<FormTheme>) =>
    edit((d) => setSettings(d, { theme: { ...settingsOf(d).theme, ...patch } }));
  const isDefault = !theme.background && !theme.button && !theme.font;
  const current = THEME_PRESETS.find(
    (p) => p.background === theme.background && p.button === theme.button && p.font === theme.font,
  );
  const id = useId();

  return (
    <div className="grid">
      <Group
        title="Theme"
        action={
          isDefault ? null : (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => set({ background: undefined, button: undefined, font: undefined })}
            >
              Back to default
            </Button>
          )
        }
      >
        <fieldset className="m-0 grid grid-cols-2 gap-2 border-0 p-0">
          <legend className="sr-only">Theme</legend>
          <Swatch
            name={`${id}-preset`}
            label="Default"
            background={THEME_DEFAULTS.background}
            button={THEME_DEFAULTS.button}
            checked={isDefault}
            onPick={() => set({ background: undefined, button: undefined, font: undefined })}
          />
          {THEME_PRESETS.map((p) => (
            <Swatch
              key={p.key}
              name={`${id}-preset`}
              label={p.name}
              background={p.background}
              button={p.button}
              checked={current?.key === p.key}
              onPick={() => set({ background: p.background, button: p.button, font: p.font })}
            />
          ))}
        </fieldset>
      </Group>
      <Group title="Colours">
        <ColourField
          label="Background"
          value={theme.background}
          fallback={THEME_DEFAULTS.background}
          onChange={(background) => set({ background })}
        />
        <ColourField
          label="Buttons"
          value={theme.button}
          fallback={THEME_DEFAULTS.button}
          onChange={(button) => set({ button })}
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Text colours are picked for you, so they stay easy to read on your background.
        </p>
        {buttonAdjusted(theme) ? (
          <p role="status" className="mt-1 text-xs text-muted-foreground">
            The button colour is adjusted slightly so its text stays readable.
          </p>
        ) : null}
      </Group>
      <Group title="Font">
        <SelectField
          label="Font"
          hideLabel
          value={theme.font ?? "inter"}
          onChange={(font) => set({ font: font === "inter" ? undefined : (font as FormFont) })}
        >
          {FORM_FONT_KEYS.map((key) => (
            <option key={key} value={key}>
              {FORM_FONTS[key].name}
            </option>
          ))}
        </SelectField>
      </Group>
      <Group title="Logo">
        <UploadRow
          label="Logo"
          tag={
            <HelpTip label="Logo">
              Shown above the questions on every page. Wide logos work too.
            </HelpTip>
          }
          imageId={theme.logoId}
          onChange={(logoId) => set({ logoId })}
        />
      </Group>
    </div>
  );
}

/** One preset: a radio styled as a tile with its background and a button. */
function Swatch({
  name,
  label,
  background,
  button,
  checked,
  onPick,
}: {
  name: string;
  label: string;
  background: string;
  button: string;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <label className="group relative grid cursor-pointer gap-1.5">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onPick}
        className="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
      />
      <span
        aria-hidden
        // Colours from core's presets, drawn as the form would show them.
        style={{ background }}
        className="flex h-12 items-end rounded-lg border border-border p-2 peer-checked:border-foreground peer-checked:ring-1 peer-checked:ring-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2"
      >
        <span style={{ background: button }} className="h-3 w-8 rounded-sm" />
      </span>
      <span className="flex items-center gap-1 text-xs font-medium">
        {label}
        {checked ? <CheckIcon aria-hidden className="size-3" /> : null}
      </span>
    </label>
  );
}

/**
 * A colour: the browser's picker and the same colour as text (#rrggbb), each changing the
 * other. Typed text is saved once it is a full colour.
 */
function ColourField({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string | undefined;
  /** What the form shows while no colour is chosen. */
  fallback: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const shown = value ?? fallback;
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? shown;
  const normal = (t: string) => {
    const s = t.trim().toLowerCase();
    return s.startsWith("#") ? s : `#${s}`;
  };
  const invalid = typed !== null && !HEX_COLOUR.test(normal(typed));
  return (
    <div className="grid gap-1 py-1">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={`${id}-text`} className="text-sm">
          {label}
        </label>
        <span className="flex items-center gap-2">
          <input
            type="color"
            aria-label={`${label} colour picker`}
            value={shown}
            onChange={(e) => {
              setTyped(null);
              onChange(e.target.value.toLowerCase());
            }}
            className="size-8 cursor-pointer rounded-md border border-input/50 bg-card p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2"
          />
          <Input
            id={`${id}-text`}
            value={text}
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-error` : undefined}
            className={cn("h-8 w-[92px] px-2 font-mono text-[0.8125rem] md:text-[0.8125rem]")}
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
      </div>
      {invalid ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {COLOUR_PROBLEM}
        </p>
      ) : null}
    </div>
  );
}

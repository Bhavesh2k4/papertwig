"use client";

// What the Design panel changes, part by part. Each patches the theme as it is in the latest
// draft, so quick edits never undo each other. Colours left alone are worked out from the others
// (core form-theme.ts); the logo is paid, the rest is on every plan.

import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import {
  adjustedColours,
  type FormTheme,
  THEME_DEFAULTS,
  themeColours,
  themeGradient,
} from "@papertwig/core/form-theme";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import { click } from "@papertwig/ui/form";
import type { Edit } from "./builder";
import { SwitchField } from "./controls";
import { Choice, ColourField, FontField } from "./design-controls";
import { drawings } from "./design-drawings";
import { UploadRow } from "./picture-slot";
import { UpgradeTag } from "./upgrade-tag";

export type Design = {
  theme: FormTheme;
  set: (patch: Partial<FormTheme>) => void;
  plan: PlanKey;
};

export function useDesign(draft: FormDefinition, edit: Edit, plan: PlanKey): Design {
  return {
    theme: settingsOf(draft).theme,
    set: (patch) => edit((d) => setSettings(d, { theme: { ...settingsOf(d).theme, ...patch } })),
    plan,
  };
}

type Colour = "background" | "gradient" | "button" | "buttonText" | "question" | "answer";
const INK = THEME_DEFAULTS.button;

/** A colour as the form draws it. */
export function drawn(theme: FormTheme, key: Colour): string {
  const c = themeColours(theme);
  const outline = theme.buttonStyle === "outline";
  switch (key) {
    case "background":
      return theme.background ?? THEME_DEFAULTS.background;
    case "gradient":
      return themeGradient(theme) ?? theme.gradient ?? THEME_DEFAULTS.background;
    case "button":
      return (outline && !theme.buttonText ? c?.["button-ink"] : c?.primary) ?? INK;
    case "buttonText":
      return outline
        ? (c?.["button-ink"] ?? INK)
        : (c?.["primary-foreground"] ?? THEME_DEFAULTS.background);
    default:
      return c?.[key] ?? INK;
  }
}

export function Colour({ of: key, label, design }: { of: Colour; label: string; design: Design }) {
  const { theme, set } = design;
  const own = key === "background" || key === "gradient" || key === "button";
  return (
    <ColourField
      label={label}
      value={theme[key]}
      shown={drawn(theme, key)}
      adjusted={adjustedColours(theme).has(key)}
      onChange={(v) => set({ [key]: v })}
      onClear={own ? undefined : () => set({ [key]: undefined })}
    />
  );
}

export function TextPart({ design }: { design: Design }) {
  const { theme, set } = design;
  return (
    <>
      <FontField label="Font" value={theme.font} onChange={(font) => set({ font })} />
      <FontField
        label="Heading font"
        value={theme.headingFont}
        same="Same"
        onChange={(headingFont) => set({ headingFont })}
      />
      <Choice
        label="Size"
        value={theme.size}
        options={[
          { value: "sm", label: "Small", drawing: drawings.small },
          { value: undefined, label: "Medium", drawing: drawings.medium },
          { value: "lg", label: "Large", drawing: drawings.large },
        ]}
        onChange={(size) => set({ size })}
      />
      <Colour of="question" label="Question colour" design={design} />
    </>
  );
}

export function AnswersPart({ design }: { design: Design }) {
  const { theme, set } = design;
  return (
    <>
      <Choice
        label="Typed answers"
        value={theme.answers}
        options={[
          { value: undefined, label: "Line", drawing: drawings.line },
          { value: "box", label: "Box", drawing: drawings.box },
        ]}
        onChange={(answers) => set({ answers })}
      />
      <Colour of="answer" label="Answer colour" design={design} />
    </>
  );
}

export function ButtonsPart({ design }: { design: Design }) {
  const { theme, set } = design;
  return (
    <>
      <Choice
        label="Style"
        value={theme.buttonStyle}
        options={[
          { value: undefined, label: "Filled", drawing: drawings.filled },
          { value: "outline", label: "Outline", drawing: drawings.outline },
        ]}
        onChange={(buttonStyle) => set({ buttonStyle })}
      />
      <Colour of="button" label="Button colour" design={design} />
      <Colour of="buttonText" label="Button text" design={design} />
      <SwitchField
        label="Full width"
        checked={theme.buttonWide ?? false}
        onChange={(on) => set({ buttonWide: on || undefined })}
      />
    </>
  );
}

export function LayoutPart({ design: { theme, set, plan } }: { design: Design }) {
  const paid = hasFeature(plan, "logo");
  return (
    <>
      <Choice
        label="Align"
        value={theme.align}
        options={[
          { value: undefined, label: "Left", drawing: drawings.left },
          { value: "centre", label: "Centre", drawing: drawings.centre },
        ]}
        onChange={(align) => set({ align })}
      />
      <Choice
        label="Corners"
        value={theme.corners}
        options={[
          { value: "sharp", label: "Sharp", drawing: drawings.sharp },
          { value: undefined, label: "Soft", drawing: drawings.soft },
          { value: "round", label: "Round", drawing: drawings.round },
        ]}
        onChange={(corners) => set({ corners })}
      />
      <UploadRow
        label={<span className="text-[0.8125rem]">Logo</span>}
        imageId={theme.logoId}
        disabled={!paid}
        tag={paid ? undefined : <UpgradeTag feature="logo" />}
        onChange={(logoId) => set({ logoId })}
      />
      {theme.logoId ? (
        <>
          <Choice
            label="Logo place"
            value={theme.logoPlace}
            options={[
              { value: undefined, label: "Left", drawing: drawings.logoLeft },
              { value: "centre", label: "Centre", drawing: drawings.logoCentre },
              { value: "right", label: "Right", drawing: drawings.logoRight },
            ]}
            onChange={(logoPlace) => set({ logoPlace })}
          />
          <Choice
            label="Logo size"
            value={theme.logoSize}
            options={[
              { value: "sm", label: "S" },
              { value: undefined, label: "M" },
              { value: "lg", label: "L" },
            ]}
            onChange={(logoSize) => set({ logoSize })}
          />
        </>
      ) : null}
    </>
  );
}

export function MotionPart({ design: { theme, set } }: { design: Design }) {
  return (
    <>
      <Choice
        label="Next page"
        value={theme.motion}
        options={[
          { value: undefined, label: "None" },
          { value: "fade", label: "Fade" },
          { value: "slide", label: "Slide" },
        ]}
        onChange={(motion) => set({ motion })}
      />
      <SwitchField
        label="Click sound"
        hint="A quiet click when a visitor moves on."
        checked={theme.sound ?? false}
        onChange={(on) => {
          if (on) click();
          set({ sound: on || undefined });
        }}
      />
    </>
  );
}

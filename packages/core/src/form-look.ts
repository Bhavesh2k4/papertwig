// The builder's ready-made themes (Phase 10), and what a theme is made of: the colours, fonts and
// shapes. Not the logo, the background picture, motion or sound: picking a theme keeps those.

import type { FormTheme } from "./form-theme.ts";

export const LOOK_KEYS = [
  "background",
  "gradient",
  "button",
  "buttonText",
  "question",
  "answer",
  "font",
  "headingFont",
  "size",
  "corners",
  "buttonStyle",
  "buttonWide",
  "answers",
  "align",
] as const satisfies readonly (keyof FormTheme)[];

/** Saved themes: the longest name, and how many one workspace keeps. */
export const THEME_NAME_CHARS = 40;
export const THEMES_PER_WORKSPACE = 30;

export type FormLook = Pick<FormTheme, (typeof LOOK_KEYS)[number]>;

/** A theme's look with every key there, so setting it clears what the last one chose. */
export function lookOf(theme: FormTheme): FormLook {
  return Object.fromEntries(LOOK_KEYS.map((k) => [k, theme[k]]));
}

export const sameLook = (a: FormTheme, b: FormTheme) => LOOK_KEYS.every((k) => a[k] === b[k]);

type Preset = {
  key: string;
  name: string;
  look: FormLook & { background: string; button: string };
};

/** Also the testimonial walls' looks: a new one needs a migration (testimonial-wall.ts). */
export const THEME_PRESETS: readonly Preset[] = [
  {
    key: "midnight",
    name: "Midnight",
    look: { background: "#15161b", button: "#9db8ff", font: "inter" },
  },
  {
    key: "forest",
    name: "Forest",
    look: { background: "#123d30", button: "#f2c14e", font: "dm-sans" },
  },
  { key: "sand", name: "Sand", look: { background: "#f6efe1", button: "#9a3412", font: "lora" } },
  {
    key: "lilac",
    name: "Lilac",
    look: { background: "#f2eeff", button: "#5b3fd1", font: "nunito" },
  },
  {
    key: "press",
    name: "Press",
    look: {
      background: "#fbfaf6",
      button: "#1a1a1a",
      font: "lora",
      headingFont: "playfair-display",
      corners: "sharp",
      buttonStyle: "outline",
      align: "centre",
    },
  },
  {
    key: "dusk",
    name: "Dusk",
    look: {
      background: "#241a4d",
      gradient: "#0f4a55",
      button: "#8ff0cb",
      font: "space-grotesk",
      corners: "round",
    },
  },
  {
    key: "peach",
    name: "Peach",
    look: {
      background: "#ffe3d1",
      gradient: "#ffc2b0",
      button: "#40162b",
      font: "dm-sans",
      headingFont: "fraunces",
      corners: "round",
      answers: "box",
    },
  },
  {
    key: "mint",
    name: "Mint",
    look: {
      background: "#e6f6ec",
      button: "#0d6443",
      question: "#0d4a33",
      font: "nunito",
      corners: "round",
      answers: "box",
    },
  },
  {
    key: "cobalt",
    name: "Cobalt",
    look: {
      background: "#2436c9",
      button: "#ffffff",
      font: "inter",
      headingFont: "bricolage-grotesque",
    },
  },
  {
    key: "brick",
    name: "Brick",
    look: { background: "#7a2e1d", button: "#ffd7a3", font: "dm-sans", headingFont: "fraunces" },
  },
  {
    key: "grid",
    name: "Grid",
    look: {
      background: "#f4f4f4",
      button: "#e0360b",
      font: "space-grotesk",
      corners: "sharp",
      answers: "box",
    },
  },
];

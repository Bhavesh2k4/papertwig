// A form's look (Phase 5 slice 6): a background colour, a button colour, a font and a logo,
// all optional and free on every plan (owner, 2026-12-14). No Zod here: the renderer and
// the builder use it in the browser; form.ts checks the shape.
//
// The owner picks two colours; every other colour the form uses (text, quiet text, fills,
// edges, the error red, the focus ring) is worked out from them, so text stays at least
// 4.5:1 and control edges 3:1 for any choice (form-theme.test.ts checks every pair, for
// every preset and for random colours). Nothing is refused: a colour that would be hard to
// read in one place is replaced there by the text colour, and a button colour whose text
// would fall under 4.5:1 (on the button or its hover) is moved just far enough.

import { contrastRatio } from "./contrast.ts";

export const HEX_COLOUR = /^#[0-9a-f]{6}$/;
export const COLOUR_PROBLEM = "Enter a colour code: # and six digits or letters a to f.";

/** Self-hosted OFL fonts (@fontsource-variable, packages/ui/form-fonts.css). */
export const FORM_FONTS = {
  inter: { name: "Inter", family: '"Inter Variable", ui-sans-serif, system-ui, sans-serif' },
  "dm-sans": { name: "DM Sans", family: '"DM Sans Variable", ui-sans-serif, sans-serif' },
  "space-grotesk": {
    name: "Space Grotesk",
    family: '"Space Grotesk Variable", ui-sans-serif, sans-serif',
  },
  nunito: { name: "Nunito", family: '"Nunito Variable", ui-rounded, ui-sans-serif, sans-serif' },
  lora: { name: "Lora", family: '"Lora Variable", ui-serif, Georgia, serif' },
  "playfair-display": {
    name: "Playfair Display",
    family: '"Playfair Display Variable", ui-serif, Georgia, serif',
  },
  fraunces: { name: "Fraunces", family: '"Fraunces Variable", ui-serif, Georgia, serif' },
} as const;
export type FormFont = keyof typeof FORM_FONTS;
export const FORM_FONT_KEYS = Object.keys(FORM_FONTS) as FormFont[];

export type FormTheme = {
  background?: string;
  button?: string;
  font?: FormFont;
  /** One of this form's uploaded pictures, shown above the questions. */
  logoId?: string;
};

/** Starting points in the builder. Picking one sets its colours and font. */
export const THEME_PRESETS: readonly {
  key: string;
  name: string;
  background: string;
  button: string;
  font: FormFont;
}[] = [
  { key: "midnight", name: "Midnight", background: "#15161b", button: "#9db8ff", font: "inter" },
  { key: "forest", name: "Forest", background: "#123d30", button: "#f2c14e", font: "dm-sans" },
  { key: "sand", name: "Sand", background: "#f6efe1", button: "#9a3412", font: "lora" },
  { key: "lilac", name: "Lilac", background: "#f2eeff", button: "#5b3fd1", font: "nunito" },
];

const INK = "#0b0b0c";
const BLACK = "#000000";
const WHITE = "#ffffff";

/** The default look's colours (theme.css's card and primary), for the builder's pickers. */
export const THEME_DEFAULTS = { background: WHITE, button: INK } as const;
const CARD = THEME_DEFAULTS.background;
const TEXT_MIN = 4.5;
const EDGE_MIN = 3;
const LIGHT_RED = "#ff8a80";
const DARK_RED = "#b3261e";

const isHex = (c: string | undefined): c is string => c !== undefined && HEX_COLOUR.test(c);

/** `a` moved towards `b` by `t` (0 to 1), channel by channel, as CSS alpha blending does. */
export function mix(a: string, b: string, t: number): string {
  const ch = (h: string, i: number) => Number.parseInt(h.slice(i, i + 2), 16);
  const out = [1, 3, 5].map((i) => Math.round(ch(a, i) * (1 - t) + ch(b, i) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

const passes = (colour: string, against: readonly string[], min: number) =>
  against.every((s) => contrastRatio(colour, s) >= min);

/** Ink or white on `bg`, whichever reads better; black when ink falls short (mid tones). */
export function textOn(bg: string): string {
  const best = contrastRatio(INK, bg) >= contrastRatio(WHITE, bg) ? INK : WHITE;
  if (contrastRatio(best, bg) >= TEXT_MIN) return best;
  return contrastRatio(BLACK, bg) >= contrastRatio(WHITE, bg) ? BLACK : WHITE;
}

/** The lightest step from `from` towards `to` that meets `min` on every surface; else `to`. */
function firstPassing(from: string, to: string, start: number, against: string[], min: number) {
  for (let w = start; w < 1; w += 0.02) {
    const c = mix(from, to, w);
    if (passes(c, against, min)) return c;
  }
  return to;
}

/** A faint fill of `bg`, towards the text when the text still reads on it, else away. */
function fill(bg: string, text: string, pole: string, by: number): string {
  const toward = mix(bg, text, by);
  const blends = [toward, mix(bg, toward, 0.3), mix(bg, toward, 0.5), mix(bg, toward, 0.7)];
  return passes(text, blends, TEXT_MIN) ? toward : mix(bg, pole, by);
}

/** The button colour and its text, both readable at rest and on hover (85% over bg). */
function buttonColours(wanted: string, bg: string): { fill: string; text: string } {
  let fillColour = wanted;
  // At most 25 steps of 4%: the last one reaches black or white, which always passes.
  for (let step = 0; step < 25; step++) {
    const hover = mix(bg, fillColour, 0.85);
    const text = [INK, WHITE, BLACK].reduce((a, b) =>
      Math.min(contrastRatio(b, fillColour), contrastRatio(b, hover)) >
      Math.min(contrastRatio(a, fillColour), contrastRatio(a, hover))
        ? b
        : a,
    );
    if (passes(text, [fillColour, hover], TEXT_MIN)) return { fill: fillColour, text };
    // Move the fill away from its text: lighter under dark text, darker under light.
    fillColour = mix(wanted, text === WHITE ? BLACK : WHITE, (step + 1) * 0.04);
  }
  return { fill: BLACK, text: WHITE };
}

/**
 * The error red: dark on light backgrounds, light on dark ones, moved towards the text
 * colour until it reads on every surface. (A themed form draws no red fills: the
 * destructive button and badge are not used on it; form-theme.test.ts checks.)
 */
function errorRed(text: string, surfaces: string[]): string {
  const worst = (red: string) => Math.min(...surfaces.map((s) => contrastRatio(red, s)));
  const red = worst(DARK_RED) >= worst(LIGHT_RED) ? DARK_RED : LIGHT_RED;
  return firstPassing(red, text, 0, surfaces, TEXT_MIN);
}

export type ThemeColours = Readonly<Record<string, string>>;

/**
 * The CSS custom properties (theme.css names, without `--`) for a theme's colours, or null
 * when it sets neither colour: the form then keeps theme.css's own look.
 */
export function themeColours(theme: FormTheme | undefined): ThemeColours | null {
  const bgSet = isHex(theme?.background);
  const buttonSet = isHex(theme?.button);
  if (!bgSet && !buttonSet) return null;
  const bg = bgSet && theme?.background ? theme.background : CARD;
  const text = textOn(bg);
  const pole = text === WHITE ? BLACK : WHITE;
  const muted = fill(bg, text, pole, 0.07);
  const surfaces = [bg, muted, mix(bg, muted, 0.3), mix(bg, muted, 0.5), mix(bg, muted, 0.7)];
  const quiet = firstPassing(bg, text, 0.5, surfaces, TEXT_MIN);
  const highlight = fill(bg, text, pole, 0.2);
  const button = buttonColours(buttonSet && theme?.button ? theme.button : text, bg);
  const destructive = errorRed(text, surfaces);
  const toolSoft = mix(bg, button.fill, 0.12);
  const soft = passes(text, [toolSoft], TEXT_MIN) ? toolSoft : muted;
  const link = passes(button.fill, [...surfaces, soft], TEXT_MIN) ? button.fill : text;
  const border = mix(bg, text, 0.16);
  return {
    background: bg,
    foreground: text,
    card: bg,
    "card-foreground": text,
    popover: bg,
    "popover-foreground": text,
    primary: button.fill,
    "primary-foreground": button.text,
    secondary: muted,
    "secondary-foreground": text,
    muted,
    "muted-foreground": quiet,
    "subtle-foreground": quiet,
    accent: muted,
    "accent-foreground": text,
    destructive,
    border,
    divider: mix(bg, text, 0.1),
    input: firstPassing(bg, text, 0.25, surfaces, EDGE_MIN),
    ring: text,
    highlight,
    tool: button.fill,
    "tool-foreground": button.text,
    "tool-soft": soft,
    "tool-muted": bg,
    "tool-border": border,
    "tool-ink": link,
    "tool-tint": muted,
  };
}

/** The CSS font-family for a theme, or null for the default (Inter, from theme.css). */
export function themeFont(theme: FormTheme | undefined): string | null {
  const key = theme?.font;
  return key && key !== "inter" && Object.hasOwn(FORM_FONTS, key) ? FORM_FONTS[key].family : null;
}

/** True when the button colour had to move so its text stays readable. */
export function buttonAdjusted(theme: FormTheme | undefined): boolean {
  if (!isHex(theme?.button)) return false;
  const colours = themeColours(theme);
  return colours !== null && colours.primary !== theme?.button;
}

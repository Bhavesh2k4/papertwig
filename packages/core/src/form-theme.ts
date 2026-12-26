// A form's look (Phase 5 slice 6; the Design panel, Phase 10): colours, a gradient or picture
// behind the form, fonts and shapes, free on every plan (owner, 2026-12-14 and 2026-12-25), and a
// logo, a paid feature. All optional. No Zod here: the renderer and the builder use it in the
// browser; form.ts checks the shape.
//
// Every colour the owner does not pick (text, quiet text, fills, edges, the error red, the focus
// ring) is worked out from the ones they do, so text stays at least 4.5:1 and control edges 3:1
// for any choice (form-theme.test.ts checks every pair, for every ready-made theme and for random
// colours). Nothing is refused: a colour that would be hard to read is moved just far enough, and
// adjustedColours says which.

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
  "bricolage-grotesque": {
    name: "Bricolage Grotesque",
    family: '"Bricolage Grotesque Variable", ui-sans-serif, sans-serif',
  },
  manrope: { name: "Manrope", family: '"Manrope Variable", ui-sans-serif, sans-serif' },
  outfit: { name: "Outfit", family: '"Outfit Variable", ui-sans-serif, sans-serif' },
  montserrat: { name: "Montserrat", family: '"Montserrat Variable", ui-sans-serif, sans-serif' },
  lora: { name: "Lora", family: '"Lora Variable", ui-serif, Georgia, serif' },
  "playfair-display": {
    name: "Playfair Display",
    family: '"Playfair Display Variable", ui-serif, Georgia, serif',
  },
  fraunces: { name: "Fraunces", family: '"Fraunces Variable", ui-serif, Georgia, serif' },
  "source-serif-4": {
    name: "Source Serif 4",
    family: '"Source Serif 4 Variable", ui-serif, Georgia, serif',
  },
  caveat: { name: "Caveat", family: '"Caveat Variable", ui-rounded, cursive' },
  "jetbrains-mono": {
    name: "JetBrains Mono",
    family: '"JetBrains Mono Variable", ui-monospace, monospace',
  },
} as const;
export type FormFont = keyof typeof FORM_FONTS;
export const FORM_FONT_KEYS = Object.keys(FORM_FONTS) as FormFont[];

export const TEXT_SIZES = ["sm", "lg"] as const;
export const CORNERS = ["sharp", "round"] as const;
export const LOGO_PLACES = ["centre", "right"] as const;
export const MOTIONS = ["fade", "slide"] as const;

/** Each choice left out is the default: medium, soft, left, filled, a line, no motion or sound. */
export type FormTheme = {
  background?: string;
  /** The background runs from `background` at the top to this. */
  gradient?: string;
  button?: string;
  buttonText?: string;
  /** Questions and titles. */
  question?: string;
  /** What visitors type and pick. */
  answer?: string;
  font?: FormFont;
  /** Questions and titles; the same as `font` when unset. */
  headingFont?: FormFont;
  size?: (typeof TEXT_SIZES)[number];
  corners?: (typeof CORNERS)[number];
  buttonStyle?: "outline";
  buttonWide?: true;
  /** Typed answers in a box, rather than on a line. */
  answers?: "box";
  align?: "centre";
  /** One of this form's uploaded pictures, behind every page without a wallpaper of its own. */
  picture?: { imageId: string; x?: number; y?: number; fade?: number };
  /** One of this form's uploaded pictures, shown above the questions. */
  logoId?: string;
  logoPlace?: (typeof LOGO_PLACES)[number];
  logoSize?: (typeof TEXT_SIZES)[number];
  /** How the next page comes in; none for visitors who ask for less motion. */
  motion?: (typeof MOTIONS)[number];
  /** A quiet click when a visitor moves on. */
  sound?: true;
};

const INK = "#0b0b0c";
const BLACK = "#000000";
const WHITE = "#ffffff";

/** The default look's colours (theme.css's card and primary), for the builder's pickers. */
export const THEME_DEFAULTS = { background: WHITE, button: INK } as const;
const CARD = THEME_DEFAULTS.background;
// A little over the 4.5 and 3 that are asked, so what lies between a gradient's steps reaches them.
const TEXT_MIN = 4.55;
const EDGE_MIN = 3.03;
/** How transparent a wallpaper is until its owner sets it, in percent. */
export const WALLPAPER_FADE = 72;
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

/** The two ends of a gradient and the steps between, or the one background. */
const STEPS = 16;
function groundsOf(bg: string, end: string | undefined): string[] {
  if (!end) return [bg];
  return Array.from({ length: STEPS + 1 }, (_, i) => mix(bg, end, i / STEPS));
}

/** The one text colour that reads everywhere on these, or null. */
function textOver(grounds: string[]): string | null {
  const best = grounds.length === 1 && grounds[0] ? textOn(grounds[0]) : null;
  return best ?? [INK, WHITE, BLACK].find((c) => passes(c, grounds, TEXT_MIN)) ?? null;
}

/** The gradient's end, moved towards its start until one text colour reads on all of it. */
function gradientEnd(bg: string, wanted: string | undefined): string | undefined {
  if (!isHex(wanted) || wanted === bg) return undefined;
  for (let w = 0; w < 1; w += 0.04) {
    const end = mix(wanted, bg, w);
    if (textOver(groundsOf(bg, end))) return end;
  }
  return undefined;
}

/** `muted` as the renderer lays it over the background: bg-muted/30, /50 and /70. */
const washes = (grounds: string[], muted: string) =>
  grounds.flatMap((g) => [g, mix(g, muted, 0.3), mix(g, muted, 0.5), mix(g, muted, 0.7)]);

/** A faint fill of `bg`, towards the text when the text still reads on it, else away. */
function fill(bg: string, grounds: string[], text: string, pole: string, by: number): string {
  const toward = mix(bg, text, by);
  return passes(text, [toward, ...washes(grounds, toward)], TEXT_MIN) ? toward : mix(bg, pole, by);
}

/** A colour the owner picked for text, moved towards the text colour until it reads. */
const readable = (wanted: string | undefined, text: string, surfaces: string[]) =>
  isHex(wanted) ? firstPassing(wanted, text, 0, surfaces, TEXT_MIN) : text;

/** A colour as words or a line on white: darkened towards the text colour until it reads. */
export const readableOnWhite = (colour: string) => firstPassing(colour, INK, 0, [WHITE], TEXT_MIN);

/** A button under the pointer: 85% of it over the background (hover:bg-primary/85). */
const buttonHover = (ground: string, colour: string) => mix(ground, colour, 0.85);

/** The button colour and its text, both readable at rest and under the pointer. */
export function buttonColours(wanted: string, grounds: string[]): { fill: string; text: string } {
  let fillColour = wanted;
  // At most 25 steps of 4%: the last one reaches black or white, which always passes.
  for (let step = 0; step < 25; step++) {
    const seen = [fillColour, ...grounds.map((g) => buttonHover(g, fillColour))];
    const worst = (c: string) => Math.min(...seen.map((s) => contrastRatio(c, s)));
    const text = [INK, WHITE, BLACK].reduce((a, b) => (worst(b) > worst(a) ? b : a));
    if (passes(text, seen, TEXT_MIN)) return { fill: fillColour, text };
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
 * when it sets none: the form then keeps theme.css's own look.
 */
export function themeColours(theme: FormTheme | undefined): ThemeColours | null {
  const t = theme ?? {};
  const picked = [t.background, t.gradient, t.button, t.buttonText, t.question, t.answer];
  if (!picked.some(isHex)) return null;
  const bg = isHex(t.background) ? t.background : CARD;
  const grounds = groundsOf(bg, themeGradient(t) ?? undefined);
  const text = textOver(grounds) ?? textOn(bg);
  const pole = text === WHITE ? BLACK : WHITE;
  const muted = fill(bg, grounds, text, pole, 0.07);
  const surfaces = [muted, ...washes(grounds, muted)];
  const quiet = firstPassing(bg, text, 0.5, surfaces, TEXT_MIN);
  const highlight = fill(bg, grounds, text, pole, 0.2);
  const button = buttonColours(isHex(t.button) ? t.button : text, grounds);
  const buttonText = isHex(t.buttonText)
    ? firstPassing(
        t.buttonText,
        button.text,
        0,
        [button.fill, ...grounds.map((g) => buttonHover(g, button.fill))],
        TEXT_MIN,
      )
    : button.text;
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
    "primary-foreground": buttonText,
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
    "tool-foreground": buttonText,
    "tool-soft": soft,
    "tool-muted": bg,
    "tool-border": border,
    "tool-ink": link,
    "tool-tint": muted,
    question: readable(t.question, text, surfaces),
    answer: readable(t.answer, text, surfaces),
    "button-ink": readable(outlineInk(t), text, surfaces),
  };
}

/** An outline button's edge and words: its own text colour, else the button's. */
const outlineInk = (t: FormTheme) => t.buttonText ?? t.button;

/** The colour the background runs to, as drawn, or null for one colour or a picture. */
export function themeGradient(theme: FormTheme | undefined): string | null {
  if (theme?.picture) return null;
  const bg = isHex(theme?.background) ? theme.background : CARD;
  return gradientEnd(bg, theme?.gradient) ?? null;
}

/** Black and white, the darkest and lightest a picture can be, under this much of `bg`. */
const under = (bg: string, percent: number) => [
  mix(BLACK, bg, percent / 100),
  mix(WHITE, bg, percent / 100),
];

/** The least transparent, in percent, that a wallpaper can be with text still readable on it. */
export function leastFade(theme: FormTheme | undefined): number {
  const bg = isHex(theme?.background) ? theme.background : CARD;
  let fade = 0;
  while (fade < 100 && !passes(textOn(bg), under(bg, fade), TEXT_MIN)) fade += 1;
  return fade;
}

/**
 * A picture behind the words (a page's wallpaper, or the form's): how much of the background colour lies over
 * it (`fade`, in percent, but never less than leastFade), and the colours that change there, so
 * text still reads whatever the picture is.
 */
export function wallpaperLook(
  theme: FormTheme | undefined,
  fade = WALLPAPER_FADE,
): {
  veil: number;
  colours: ThemeColours;
} {
  const bg = isHex(theme?.background) ? theme.background : CARD;
  const text = textOn(bg);
  const percent = Math.max(fade, leastFade(theme));
  const surfaces = [bg, ...under(bg, percent)];
  return {
    veil: percent / 100,
    colours: {
      "muted-foreground": text,
      "subtle-foreground": text,
      destructive: errorRed(text, surfaces),
      input: firstPassing(bg, text, 0.25, surfaces, EDGE_MIN),
      question: readable(theme?.question, text, surfaces),
      answer: readable(theme?.answer, text, surfaces),
      "button-ink": readable(theme && outlineInk(theme), text, surfaces),
    },
  };
}

/** The CSS font-family for a font from the list, or null for the default (Inter, theme.css). */
export function fontFamily(key: FormFont | undefined): string | null {
  return key && key !== "inter" && Object.hasOwn(FORM_FONTS, key) ? FORM_FONTS[key].family : null;
}

/** The colours that had to move so everything stays readable. */
export function adjustedColours(theme: FormTheme): ReadonlySet<keyof FormTheme> {
  const colours = themeColours(theme);
  const outline = theme.buttonStyle === "outline";
  const drawn: [keyof FormTheme, string | null | undefined][] = [
    ["gradient", theme.picture ? theme.gradient : themeGradient(theme)],
    ["button", outline && !theme.buttonText ? colours?.["button-ink"] : colours?.primary],
    ["buttonText", outline ? colours?.["button-ink"] : colours?.["primary-foreground"]],
    ["question", colours?.question],
    ["answer", colours?.answer],
  ];
  return new Set(
    drawn.filter(([key, now]) => isHex(theme[key] as string) && theme[key] !== now).map(([k]) => k),
  );
}

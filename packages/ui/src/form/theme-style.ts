// A form's theme on the page (Phase 5 slice 6): core's colours as theme.css's custom
// properties, and the chosen font, set as an inline style on the element that holds the
// form, so everything inside reads them through the usual classes (bg-card, text-primary).
// Only the chosen font's files load: form-fonts.css declares them all, but a browser
// fetches a font only when text uses it. No "use client": the pages' server components
// style their frame with it too.

import type { FormDefinition } from "@papertwig/core";
import { type FormTheme, themeColours, themeFont } from "@papertwig/core/form-theme";
import type { CSSProperties } from "react";

/** The theme as an inline style, or undefined for the default look (theme.css as is). */
export function themeStyle(def: FormDefinition | undefined): CSSProperties | undefined {
  return themeStyleOf(def?.settings?.theme);
}

/** The same for a theme alone, such as a testimonial wall's look (Phase 8 slice 7). */
export function themeStyleOf(theme: FormTheme | undefined): CSSProperties | undefined {
  const colours = themeColours(theme);
  const font = themeFont(theme);
  if (!colours && !font) return undefined;
  const style: Record<string, string> = {};
  for (const [name, value] of Object.entries(colours ?? {})) style[`--${name}`] = value;
  if (font) style.fontFamily = font;
  return style as CSSProperties;
}

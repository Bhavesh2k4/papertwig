// A form's theme on the page (Phase 5 slice 6): core's colours as theme.css's custom
// properties, the chosen fonts, text size and corners, set as an inline style on the element
// that holds the form, so everything inside reads them through the usual classes (bg-card, text-primary).
// Only the chosen font's files load: form-fonts.css declares them all, but a browser
// fetches a font only when text uses it. No "use client": the pages' server components
// style their frame with it too.

import type { FormDefinition } from "@papertwig/core";
import {
  FORM_FONTS,
  type FormTheme,
  fontFamily,
  type ThemeColours,
  themeColours,
  themeGradient,
} from "@papertwig/core/form-theme";
import type { CSSProperties } from "react";

/** Colours by theme.css's names, as custom properties. */
export const colourStyle = (colours: ThemeColours) =>
  Object.fromEntries(Object.entries(colours).map(([name, value]) => [`--${name}`, value]));

/** tokens.css's corners: buttons and rows, small things, cards, tick boxes. */
const CORNERS = {
  sharp: ["0px", "0px", "0px", "0px"],
  round: ["1.375rem", "0.625rem", "1.5rem", "6px"],
};
const TEXT_SCALE = { sm: "0.875", lg: "1.175" };

/** The theme as an inline style, or undefined for the default look (theme.css as is). */
export function themeStyle(def: FormDefinition | undefined): CSSProperties | undefined {
  return themeStyleOf(def?.settings?.theme);
}

/** The same for a theme alone, such as a testimonial wall's look (Phase 8 slice 7). */
export function themeStyleOf(theme: FormTheme | undefined): CSSProperties | undefined {
  const style: Record<string, string> = colourStyle(themeColours(theme) ?? {});
  const gradient = themeGradient(theme);
  if (gradient)
    style.backgroundImage = `linear-gradient(170deg, ${style["--background"]}, ${gradient})`;
  const font = fontFamily(theme?.font);
  if (font) style.fontFamily = font;
  // Inter by name when only the rest of the form has another font.
  const heading = theme?.headingFont;
  if (heading && heading !== (theme?.font ?? "inter"))
    style["--heading-font"] = FORM_FONTS[heading].family;
  if (theme?.size) style["--text-scale"] = TEXT_SCALE[theme.size];
  if (theme?.corners) {
    const [lg = "", md = "", xl = "", check = ""] = CORNERS[theme.corners];
    Object.assign(style, {
      "--corner-lg": lg,
      "--corner-md": md,
      "--corner-xl": xl,
      "--corner-check": check,
    });
  }
  return Object.keys(style).length > 0 ? (style as CSSProperties) : undefined;
}

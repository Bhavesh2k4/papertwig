"use client";

import { type CSSProperties, createContext, useContext } from "react";

// Select lists and the date picker open in a portal outside the themed form; they take the
// form's theme (theme-style.ts) from here.
const ThemeContext = createContext<CSSProperties | undefined>(undefined);
export const ThemeProvider = ThemeContext.Provider;

/** The theme for a popup opened from inside the form (select list, calendar). */
export function usePopupTheme() {
  const theme = useContext(ThemeContext);
  // A gradient belongs to the page, not to each list on it.
  return theme && { ...theme, backgroundImage: undefined };
}

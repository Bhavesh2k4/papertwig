import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { FORM_FONT_KEYS, FORM_FONTS, THEME_PRESETS } from "@papertwig/core/form-theme";
import { describe, expect, it } from "vitest";
import { themeStyle } from "./theme-style";

const uiRoot = join(import.meta.dirname, "..", "..");
const repoRoot = join(uiRoot, "..", "..");
const require = createRequire(join(uiRoot, "package.json"));
const formFontsCss = readFileSync(join(uiRoot, "form-fonts.css"), "utf8");
// theme.css imports its colour blocks from tokens.css.
const themeCss = ["tokens.css", "theme.css"]
  .map((file) => readFileSync(join(uiRoot, file), "utf8"))
  .join("\n");

const firstFamily = (family: string) => family.split(",")[0]?.trim().replaceAll('"', "") ?? "";
const base = { layout: "single" as const, questions: [] };

describe("form fonts", () => {
  // Each choice's family must be the one its @fontsource package declares, or the browser
  // silently falls back to a system font.
  it.each(FORM_FONT_KEYS)("%s names the family its CSS declares", (key) => {
    const family = firstFamily(FORM_FONTS[key].family);
    const pkg = `@fontsource-variable/${key}`;
    const imported = key === "inter" ? themeCss : formFontsCss;
    expect(imported).toContain(`@import "${pkg}";`);
    const css = readFileSync(require.resolve(`${pkg}/index.css`), "utf8");
    expect(css).toContain(`font-family: '${family}'`);
  });

  it("form-fonts.css imports only the listed fonts, never from Google", () => {
    const imports = [...formFontsCss.matchAll(/@import "([^"]+)";/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(
      FORM_FONT_KEYS.filter((k) => k !== "inter")
        .map((k) => `@fontsource-variable/${k}`)
        .sort(),
    );
    expect(formFontsCss).not.toMatch(/googleapis|gstatic|url\(/);
  });
});

describe("themeStyle", () => {
  it("leaves the default look alone", () => {
    expect(themeStyle(undefined)).toBeUndefined();
    expect(themeStyle(base)).toBeUndefined();
    expect(themeStyle({ ...base, settings: { theme: { font: "inter" } } })).toBeUndefined();
  });

  it("sets theme.css's custom properties and the font", () => {
    const p = THEME_PRESETS[0];
    if (!p) throw new Error("no presets");
    const style = themeStyle({
      ...base,
      settings: { theme: { background: p.background, button: p.button, font: "lora" } },
    }) as Record<string, string>;
    expect(style["--background"]).toBe(p.background);
    expect(style["--card"]).toBe(p.background);
    expect(style["--primary"]).toBe(p.button);
    expect(style.fontFamily).toBe(FORM_FONTS.lora.family);
    for (const [name, value] of Object.entries(style)) {
      if (name === "fontFamily") continue;
      // Every property is one theme.css declares, with a plain colour.
      expect(themeCss).toContain(`${name}:`);
      expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("sets only the font when only a font is chosen", () => {
    expect(themeStyle({ ...base, settings: { theme: { font: "fraunces" } } })).toEqual({
      fontFamily: FORM_FONTS.fraunces.family,
    });
  });
});

// form-theme.ts keeps the error red readable on every surface but not on its own soft
// fills, so a themed page must not draw any (the destructive button and badge).
describe("themed pages draw no red fills", () => {
  const dirs = [
    join(uiRoot, "src", "form"),
    join(repoRoot, "apps", "pages", "app", "[formSlug]"),
    join(repoRoot, "apps", "pages", "app", "embed"),
  ];
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(join(dir, e.name))
        : /\.tsx?$/.test(e.name) && !e.name.includes(".test.")
          ? [join(dir, e.name)]
          : [],
    );
  it.each(dirs.flatMap(files).map((f) => [f.slice(repoRoot.length + 1), f]))("%s", (_n, f) => {
    const src = readFileSync(f, "utf8");
    expect(src).not.toMatch(/bg-destructive\/|variant="destructive"|variant: "destructive"/);
  });
});

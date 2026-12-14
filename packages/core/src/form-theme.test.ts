import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";
import { FormDraft } from "./form.ts";
import { formPictures, settingsOf } from "./form-access.ts";
import { setSettings } from "./form-edit.ts";
import {
  buttonAdjusted,
  FORM_FONT_KEYS,
  FORM_FONTS,
  type FormTheme,
  mix,
  THEME_PRESETS,
  textOn,
  themeColours,
  themeFont,
} from "./form-theme.ts";

const hex = fc
  .tuple(fc.nat(255), fc.nat(255), fc.nat(255))
  .map((c) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`);

/**
 * Every pair the form draws, as it renders: text on surfaces and on the tinted classes the
 * renderer and its components use (bg-muted/30, bg-primary/85 on hover, text-card on
 * bg-foreground), at 4.5:1; control edges and the focus ring at 3:1.
 */
function problems(theme: FormTheme): string[] {
  const t = themeColours(theme);
  if (!t) return ["no colours"];
  const c = (name: string) => {
    const v = t[name];
    if (!v) throw new Error(`missing --${name}`);
    return v;
  };
  const bg = c("background");
  const over = (name: string, alpha: number) => mix(bg, c(name), alpha);
  const fills: [string, string][] = [
    ["background", bg],
    ["card", c("card")],
    ["popover", c("popover")],
    ["muted", c("muted")],
    ["muted/30", over("muted", 0.3)],
    ["muted/50", over("muted", 0.5)],
    ["muted/70", over("muted", 0.7)],
  ];
  const onFills = ["foreground", "muted-foreground", "subtle-foreground", "destructive"];
  const pairs: [string, string, string, number][] = [
    ...fills.flatMap(([on, fill]) =>
      onFills.map((n): [string, string, string, number] => [`${n} on ${on}`, c(n), fill, 4.5]),
    ),
    ["card-foreground on card", c("card-foreground"), c("card"), 4.5],
    ["popover-foreground", c("popover-foreground"), c("popover"), 4.5],
    ["secondary-foreground", c("secondary-foreground"), c("secondary"), 4.5],
    ["accent-foreground", c("accent-foreground"), c("accent"), 4.5],
    ["foreground on highlight", c("foreground"), c("highlight"), 4.5],
    ["card on foreground", c("card"), c("foreground"), 4.5],
    ["primary-foreground", c("primary-foreground"), c("primary"), 4.5],
    ["primary-foreground on hover", c("primary-foreground"), over("primary", 0.85), 4.5],
    ["tool-foreground", c("tool-foreground"), c("tool"), 4.5],
    ["tool-foreground on hover", c("tool-foreground"), over("tool", 0.85), 4.5],
    ["foreground on tool-soft", c("foreground"), c("tool-soft"), 4.5],
    ["tool-ink on background", c("tool-ink"), bg, 4.5],
    ["tool-ink on tool-soft", c("tool-ink"), c("tool-soft"), 4.5],
    ["input on background", c("input"), bg, 3],
    ["input on muted", c("input"), c("muted"), 3],
    ["ring on background", c("ring"), bg, 3],
  ];
  return pairs
    .filter(([, a, b, min]) => contrastRatio(a, b) < min)
    .map(([n, a, b]) => `${n}: ${a} on ${b} is ${contrastRatio(a, b).toFixed(2)}:1`);
}

describe("themeColours", () => {
  it("keeps theme.css's own look when no colour is chosen", () => {
    expect(themeColours(undefined)).toBeNull();
    expect(themeColours({})).toBeNull();
    expect(themeColours({ font: "lora", logoId: crypto.randomUUID() })).toBeNull();
  });

  it.each(THEME_PRESETS)("preset $name keeps every pair readable", (p) => {
    expect(problems(p)).toEqual([]);
    // A preset's own button colour is used as chosen.
    expect(buttonAdjusted(p)).toBe(false);
  });

  it("keeps every pair readable for any background and button colour", () => {
    fc.assert(
      fc.property(hex, hex, (background, button) => {
        expect(problems({ background, button })).toEqual([]);
      }),
      { numRuns: 3000 },
    );
  });

  it("keeps every pair readable with only one colour chosen", () => {
    fc.assert(
      fc.property(hex, (colour) => {
        expect(problems({ background: colour })).toEqual([]);
        expect(problems({ button: colour })).toEqual([]);
      }),
      { numRuns: 1000 },
    );
  });

  it.each([
    "#777777",
    "#767676",
    "#808080",
    "#ff0000",
    "#00ff00",
    "#0000ff",
    "#ffff00",
    "#000000",
    "#ffffff",
  ])("handles the hard mid tones and extremes: %s", (colour) => {
    for (const other of ["#000000", "#ffffff", "#777777", colour]) {
      expect(problems({ background: colour, button: other })).toEqual([]);
      expect(problems({ background: other, button: colour })).toEqual([]);
    }
  });

  it("uses the button colour as chosen when its text reads, and says when it moved", () => {
    const t = themeColours({ background: "#ffffff", button: "#3447ff" });
    expect(t?.primary).toBe("#3447ff");
    expect(t?.["primary-foreground"]).toBe("#ffffff");
    expect(buttonAdjusted({ background: "#ffffff", button: "#3447ff" })).toBe(false);
    // Mid grey on black: dark text on it falls under 4.5:1 on hover, so it moves lighter.
    const moved = { background: "#000000", button: "#787878" };
    expect(buttonAdjusted(moved)).toBe(true);
    expect(problems(moved)).toEqual([]);
  });

  it("picks light text on dark backgrounds and dark text on light ones", () => {
    expect(themeColours({ background: "#15161b" })?.foreground).toBe("#ffffff");
    expect(themeColours({ background: "#f6efe1" })?.foreground).toBe("#0b0b0c");
    // Without a button colour the button takes the text colour.
    expect(themeColours({ background: "#15161b" })?.primary).toBe("#ffffff");
  });

  it("links take the button colour only where it reads as text", () => {
    expect(themeColours({ background: "#ffffff", button: "#3447ff" })?.["tool-ink"]).toBe(
      "#3447ff",
    );
    expect(themeColours({ background: "#ffffff", button: "#f9d44d" })?.["tool-ink"]).toBe(
      "#0b0b0c",
    );
  });

  it("textOn is at least 4.5:1 on every colour", () => {
    fc.assert(
      fc.property(hex, (bg) => {
        expect(contrastRatio(textOn(bg), bg)).toBeGreaterThanOrEqual(4.5);
      }),
    );
  });
});

describe("themeFont", () => {
  it("is null for the default and for Inter, a family for the others", () => {
    expect(themeFont(undefined)).toBeNull();
    expect(themeFont({ font: "inter" })).toBeNull();
    for (const key of FORM_FONT_KEYS.filter((k) => k !== "inter")) {
      expect(themeFont({ font: key })).toBe(FORM_FONTS[key].family);
    }
  });

  it("never writes anything but a family from the list", () => {
    expect(themeFont({ font: "x; background:url(//evil)" as never })).toBeNull();
    expect(themeFont({ font: "constructor" as never })).toBeNull();
  });
});

describe("the theme in a form's settings", () => {
  const base = { layout: "single" as const, questions: [] };
  const issues = (theme: unknown) => {
    const r = FormDraft.safeParse({ ...base, settings: { theme } });
    return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
  };

  it("accepts colours, a font from the list and a logo", () => {
    expect(
      issues({
        background: "#15161b",
        button: "#9db8ff",
        font: "fraunces",
        logoId: crypto.randomUUID(),
      }),
    ).toEqual([]);
    expect(issues({})).toEqual([]);
  });

  it.each([
    "red",
    "#fff",
    "#FFFFFF",
    "#ffffff;}",
    "#ffffff; background:url(x)",
    "url(https://evil.test)",
    "var(--x)",
    " #ffffff",
    "#gggggg",
  ])("refuses the colour %j", (colour) => {
    expect(issues({ background: colour })).toEqual(["settings.theme.background"]);
    expect(issues({ button: colour })).toEqual(["settings.theme.button"]);
  });

  it("refuses an unknown font, a logo that is not an id and unknown keys", () => {
    expect(issues({ font: "Comic Sans" })).toEqual(["settings.theme.font"]);
    expect(issues({ logoId: "../../etc" })).toEqual(["settings.theme.logoId"]);
    expect(issues({ css: "body{}" })).toEqual(["settings.theme"]);
  });

  it("settingsOf gives an empty theme by default; an emptied theme is dropped", () => {
    expect(settingsOf(base).theme).toEqual({});
    const themed = setSettings(base, { theme: { font: "lora" } });
    expect(settingsOf(themed).theme).toEqual({ font: "lora" });
    expect(setSettings(themed, { theme: { font: undefined } })).toEqual(base);
  });

  it("lists the logo with the form's pictures, so publish checks it is the form's own", () => {
    const logoId = crypto.randomUUID();
    const def = setSettings(base, { theme: { logoId } });
    expect(formPictures(def)).toEqual([{ imageId: logoId, path: ["settings", "theme", "logoId"] }]);
  });
});

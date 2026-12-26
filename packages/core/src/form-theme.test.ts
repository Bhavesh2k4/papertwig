import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";
import { FormDraft } from "./form.ts";
import { formPictures, settingsOf } from "./form-access.ts";
import { setSettings } from "./form-edit.ts";
import { lookOf, sameLook, THEME_PRESETS } from "./form-look.ts";
import {
  adjustedColours,
  FORM_FONT_KEYS,
  FORM_FONTS,
  type FormTheme,
  fontFamily,
  leastFade,
  mix,
  textOn,
  themeColours,
  themeGradient,
  WALLPAPER_FADE,
  wallpaperLook,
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
  const end = themeGradient(theme);
  // A gradient: its ends and what lies between, at other steps than the code's.
  const grounds = end ? Array.from({ length: 24 }, (_, i) => mix(bg, end, i / 23)) : [bg];
  return [...new Set(grounds.flatMap((ground) => problemsOn(ground, c)))];
}

function problemsOn(bg: string, c: (name: string) => string): string[] {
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
  const onFills = [
    "foreground",
    "muted-foreground",
    "subtle-foreground",
    "destructive",
    "question",
    "answer",
    "button-ink",
  ];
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

describe("wallpaperLook", () => {
  // The veil's blend with any pixel lies between its blends with black and white.
  const unreadable = (theme: FormTheme, fade?: number) => {
    const bg = theme.background ?? "#ffffff";
    const { veil, colours } = wallpaperLook(theme, fade);
    const text = textOn(bg);
    return ["#000000", "#ffffff"].flatMap((pixel) => {
      const on = mix(pixel, bg, veil);
      const pairs: [string, string | undefined, number][] = [
        ["text", text, 4.5],
        ["quiet text", colours["muted-foreground"], 4.5],
        ["placeholder", colours["subtle-foreground"], 4.5],
        ["error", colours.destructive, 4.5],
        ["edge", colours.input, 3],
        ["question", colours.question, 4.5],
        ["answer", colours.answer, 4.5],
        ["outline button", colours["button-ink"], 4.5],
      ];
      return pairs.filter(([, c, min]) => !c || contrastRatio(c, on) < min).map(([n]) => n);
    });
  };

  it("keeps every preset readable over any picture, and shows the picture", () => {
    for (const theme of [{}, ...THEME_PRESETS.map((p) => p.look)]) {
      expect(unreadable(theme)).toEqual([]);
      expect(wallpaperLook(theme).veil).toBeLessThan(0.85);
    }
  });

  it("keeps any colours readable over any picture, however transparent it is set", () => {
    const fade = fc.option(fc.nat(100), { nil: undefined });
    fc.assert(
      fc.property(
        hex,
        hex,
        hex,
        hex,
        fade,
        (background, question, answer, button, f) =>
          unreadable({ background, question, answer, button }, f).length === 0,
      ),
    );
  });

  it("is as transparent as it is set to, down to the least that is readable", () => {
    const least = leastFade({});
    expect(least).toBeLessThan(WALLPAPER_FADE);
    expect(wallpaperLook({}, 90).veil).toBe(0.9);
    expect(wallpaperLook({}, 0).veil).toBe(least / 100);
    expect(wallpaperLook({}).veil).toBe(WALLPAPER_FADE / 100);
  });
});

describe("themeColours", () => {
  it("keeps theme.css's own look when no colour is chosen", () => {
    expect(themeColours(undefined)).toBeNull();
    expect(themeColours({})).toBeNull();
    expect(themeColours({ font: "lora", logoId: crypto.randomUUID() })).toBeNull();
  });

  it.each(THEME_PRESETS)(
    "theme $name keeps every pair readable, in its own colours",
    ({ look }) => {
      expect(problems(look)).toEqual([]);
      expect([...adjustedColours(look)]).toEqual([]);
    },
  );

  it("keeps every pair readable for any colours together, gradient and all", () => {
    const maybe = fc.option(hex, { nil: undefined });
    const theme = fc.record({
      background: maybe,
      gradient: hex,
      button: maybe,
      buttonText: maybe,
      question: maybe,
      answer: maybe,
    });
    fc.assert(
      fc.property(theme, (t) => {
        expect(problems(t)).toEqual([]);
      }),
      { numRuns: 150 },
    );
  });

  it("runs the gradient to the colour chosen, or as near as text allows", () => {
    expect(themeGradient({ background: "#ffe3d1", gradient: "#ffc2b0" })).toBe("#ffc2b0");
    // No text reads on both black and white.
    const far = { background: "#ffffff", gradient: "#000000" };
    expect(themeGradient(far)).not.toBe("#000000");
    expect([...adjustedColours(far)]).toEqual(["gradient"]);
    // A picture takes the gradient's place.
    const picture = { imageId: crypto.randomUUID() };
    expect(themeGradient({ gradient: "#ffc2b0", picture })).toBeNull();
    expect(adjustedColours({ gradient: "#ffc2b0", picture }).size).toBe(0);
  });

  it("uses text colours as chosen when they read, and says which moved", () => {
    const fine = { background: "#ffffff", question: "#7a2e1d", answer: "#2436c9" };
    expect(themeColours(fine)).toMatchObject({ question: "#7a2e1d", answer: "#2436c9" });
    expect(adjustedColours(fine).size).toBe(0);
    const faint = { background: "#ffffff", question: "#eeeeee", button: "#111111" };
    expect([...adjustedColours({ ...faint, buttonText: "#222222" })]).toEqual([
      "buttonText",
      "question",
    ]);
    // An outline button is drawn in its colour on the background, so yellow on white moves.
    const outline = { background: "#ffffff", button: "#ffe000", buttonStyle: "outline" } as const;
    expect([...adjustedColours(outline)]).toEqual(["button"]);
    expect(adjustedColours({ ...outline, buttonStyle: undefined }).size).toBe(0);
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
    expect(adjustedColours({ background: "#ffffff", button: "#3447ff" }).size).toBe(0);
    // Mid grey on black: dark text on it falls under 4.5:1 on hover, so it moves lighter.
    const moved = { background: "#000000", button: "#787878" };
    expect([...adjustedColours(moved)]).toEqual(["button"]);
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

describe("fontFamily", () => {
  it("is null for the default and for Inter, a family for the others", () => {
    expect(fontFamily(undefined)).toBeNull();
    expect(fontFamily("inter")).toBeNull();
    for (const key of FORM_FONT_KEYS.filter((k) => k !== "inter")) {
      expect(fontFamily(key)).toBe(FORM_FONTS[key].family);
    }
  });

  it("never writes anything but a family from the list", () => {
    expect(fontFamily("x; background:url(//evil)" as never)).toBeNull();
    expect(fontFamily("constructor" as never)).toBeNull();
  });
});

describe("a ready-made theme", () => {
  it("replaces the last one's look and keeps the logo, picture and motion", () => {
    const [a, b] = THEME_PRESETS.filter((p) => p.key === "press" || p.key === "mint");
    if (!a || !b) throw new Error("no themes");
    const kept = { logoId: crypto.randomUUID(), motion: "fade" } as const;
    const next: FormTheme = { ...kept, ...lookOf(a.look), ...lookOf(b.look) };
    expect(next.headingFont).toBeUndefined();
    expect(next).toMatchObject(kept);
    expect(sameLook(next, b.look)).toBe(true);
    expect(sameLook(next, a.look)).toBe(false);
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
    for (const { look } of THEME_PRESETS) expect(issues(look)).toEqual([]);
  });

  it("accepts shapes, a picture, motion and sound, and nothing else in their place", () => {
    const picture = { imageId: crypto.randomUUID(), x: 20, y: 80, fade: 60 };
    expect(
      issues({
        size: "lg",
        corners: "round",
        buttonStyle: "outline",
        buttonWide: true,
        answers: "box",
        align: "centre",
        picture,
        logoPlace: "right",
        logoSize: "sm",
        motion: "slide",
        sound: true,
      }),
    ).toEqual([]);
    expect(issues({ corners: "9px" })).toEqual(["settings.theme.corners"]);
    expect(issues({ motion: "spin" })).toEqual(["settings.theme.motion"]);
    expect(issues({ picture: { ...picture, imageId: "x" } })).toEqual([
      "settings.theme.picture.imageId",
    ]);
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
    expect(issues({ gradient: colour })).toEqual(["settings.theme.gradient"]);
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

  it("lists the logo and the picture behind the form, so publish checks they are its own", () => {
    const logoId = crypto.randomUUID();
    const imageId = crypto.randomUUID();
    const def = setSettings(base, { theme: { logoId, picture: { imageId } } });
    expect(formPictures(def)).toEqual([
      { imageId: logoId, path: ["settings", "theme", "logoId"] },
      { imageId, path: ["settings", "theme", "picture", "imageId"] },
    ]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast.ts";

const uiRoot = join(import.meta.dirname, "..");
const repoRoot = join(uiRoot, "..", "..");
// The colour blocks live in tokens.css (shared with the docs site); theme.css imports it.
const themeCss = ["tokens.css", "theme.css"]
  .map((file) => readFileSync(join(uiRoot, file), "utf8"))
  .join("\n");

// Custom properties declared in one block, as written (a hex or a var() reference).
function declarations(selector: RegExp): Map<string, string> {
  const block = themeCss.match(selector);
  if (!block?.[1]) throw new Error(`tokens.css or theme.css has no block matching ${selector}`);
  const found = new Map<string, string>();
  for (const m of block[1].matchAll(/--([a-z0-9-]+):\s*([^;]+);/gi)) {
    if (m[1] && m[2]) found.set(m[1], m[2].trim().toLowerCase());
  }
  return found;
}

// Resolves var(--x) chains to a #rrggbb value.
function resolve(scope: Map<string, string>, name: string, depth = 0): string {
  const raw = scope.get(name);
  if (!raw || depth > 8) throw new Error(`Token --${name} missing or circular`);
  const ref = raw.match(/^var\(--([a-z0-9-]+)\)$/);
  if (ref?.[1]) return resolve(scope, ref[1], depth + 1);
  if (!/^#[0-9a-f]{6}$/.test(raw)) throw new Error(`Token --${name} is not #rrggbb: ${raw}`);
  return raw;
}

const rootDecls = declarations(/:root,\s*\.customer-look\s*{([^}]*)}/);
// The app's look (html data-look="stone"): these over :root's.
const stoneDecls = declarations(/:root\[data-look="stone"\]\s*{([^}]*)}/);
// Colour tokens only (radius and the like are skipped).
const isColour = (name: string): boolean => {
  try {
    resolve(rootDecls, name);
    return true;
  } catch {
    return false;
  }
};
const colours = (scope: Map<string, string>) =>
  new Map([...rootDecls.keys()].filter(isColour).map((name) => [name, resolve(scope, name)]));

// Every check runs on both looks: customers' pages (:root) and the app's stone.
const looks = [
  { look: "pages", scope: rootDecls },
  { look: "app", scope: new Map([...rootDecls, ...stoneDecls]) },
];

const tools = ["forms", "feedback", "testimonials"] as const;

// Tokens as seen inside [data-tool="..."]: the tool block overrides :root.
function toolScope(
  tool: (typeof tools)[number],
  look: Map<string, string>,
): (name: string) => string {
  const own = declarations(new RegExp(`\\[data-tool="${tool}"\\]\\s*{([^}]*)}`));
  const scope = new Map([...look, ...own]);
  return (name) => resolve(scope, name);
}

// Colour of `top` at `alpha` over `bottom`, as used by classes like bg-destructive/10.
function over(top: string, alpha: number, bottom: string): string {
  const hex = (h: string, i: number) => Number.parseInt(h.slice(i, i + 2), 16);
  const mixed = [1, 3, 5].map((i) =>
    Math.round(hex(top, i) * alpha + hex(bottom, i) * (1 - alpha)),
  );
  return `#${mixed.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

describe("contrastRatio", () => {
  it("matches known WCAG values", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("rejects anything but #rrggbb", () => {
    expect(() => contrastRatio("red", "#ffffff")).toThrow();
  });
});

describe.each(looks)("theme tokens, $look", ({ scope }) => {
  const theme = colours(scope);
  const token = (name: string): string => {
    const value = theme.get(name);
    if (!value) throw new Error(`Token --${name} missing`);
    return value;
  };

  it("parses the colour tokens", () => {
    expect(theme.size).toBeGreaterThan(50);
    expect(rootDecls.get("radius")).toBeDefined();
    // The app's look only changes tokens that exist.
    for (const name of stoneDecls.keys()) expect(rootDecls.has(name)).toBe(true);
  });

  const surfaces = ["background", "card", "muted", "sidebar"];

  // Text on surfaces: at least 4.5:1 (AGENTS.md, WCAG AA for body text).
  const textPairs: [string, string][] = [
    ["card-foreground", "card"],
    ["popover-foreground", "popover"],
    ["primary-foreground", "primary"],
    ["secondary-foreground", "secondary"],
    ["accent-foreground", "accent"],
    ["foreground", "highlight"],
    ["destructive", "background"],
    ["destructive", "card"],
    ["success", "background"],
    ["success", "card"],
    ["success", "success-soft"],
    ["primary-foreground", "success"],
    ...surfaces.flatMap((s): [string, string][] => [
      ["foreground", s],
      ["muted-foreground", s],
      ["subtle-foreground", s],
    ]),
  ];

  it.each(textPairs)("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  // Tinted classes in components (text-x/60, bg-destructive/15, ...) are checked as
  // rendered: the colour blended over the surface it sits on. Dark variants are unused.
  const componentDir = join(uiRoot, "src", "components");
  const classes = readdirSync(componentDir)
    .flatMap((f) => readFileSync(join(componentDir, f), "utf8").split(/[\s"'`]+/))
    .filter((c) => !c.includes("dark:"))
    .map((c) => c.split(":").pop() ?? "");
  const tinted = (prefix: string) => [
    ...new Set(
      classes.flatMap((c) => {
        const m = c.match(new RegExp(`^${prefix}-([a-z-]+)/(\\d+)$`));
        return m?.[1] && m[2] && theme.has(m[1]) ? [`${m[1]}/${m[2]}`] : [];
      }),
    ),
  ];
  const parse = (t: string): [string, number] => {
    const [name = "", pct = "100"] = t.split("/");
    return [name, Number(pct) / 100];
  };

  it("finds tinted classes to check", () => {
    expect(tinted("text").length + tinted("bg").length).toBeGreaterThan(0);
  });

  it.each(tinted("text"))("text-%s is at least 4.5:1 on background, card and muted", (t) => {
    const [name, alpha] = parse(t);
    for (const surface of ["background", "card", "muted"]) {
      const text = over(token(name), alpha, token(surface));
      expect(contrastRatio(text, token(surface))).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Text that sits on each tinted fill.
  const textOn: Record<string, string> = {
    destructive: "destructive",
    primary: "primary-foreground",
  };
  it.each(tinted("bg").filter((t) => parse(t)[0] in textOn))(
    "text on bg-%s is at least 4.5:1",
    (t) => {
      const [name, alpha] = parse(t);
      const fill = over(token(name), alpha, token("background"));
      expect(contrastRatio(token(textOn[name] ?? ""), fill)).toBeGreaterThanOrEqual(4.5);
    },
  );

  // Focus rings must stay solid enough to see (3:1 against the page, WCAG 1.4.11).
  it.each(tinted("ring").filter((t) => parse(t)[0] === "ring"))(
    "focus ring-%s is at least 3:1 on background",
    (t) => {
      const [name, alpha] = parse(t);
      const ring = over(token(name), alpha, token("background"));
      expect(contrastRatio(ring, token("background"))).toBeGreaterThanOrEqual(3);
    },
  );

  // Control edges and the focus ring: at least 3:1 (WCAG 1.4.11 non-text contrast).
  it.each([
    ["input", "background"],
    ["input", "card"],
    ["input", "sidebar"],
    ["ring", "background"],
    ["ring", "card"],
  ])("%s against %s is at least 3:1", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(3);
  });
});

// Each tool's accents, checked as they resolve inside its data-tool scope.
describe.each(looks.flatMap((l) => tools.map((tool) => ({ ...l, tool }))))(
  "tool $tool, $look",
  ({ tool, scope }) => {
    const t = toolScope(tool, scope);
    const text: [string, string][] = [
      ["tool-foreground", "tool"],
      ["tool-ink", "background"],
      ["tool-ink", "card"],
      ["tool-ink", "tool-muted"],
      ["tool-ink", "tool-soft"],
      ["foreground", "tool"],
      ["foreground", "tool-soft"],
      ["foreground", "tool-muted"],
      ["muted-foreground", "tool-muted"],
      ["muted-foreground", "tool-soft"],
      ["foreground", "tool-tint"],
      ["tool-ink", "tool-tint"],
    ];
    it.each(text)("%s on %s is at least 4.5:1", (fg, bg) => {
      if (fg === "foreground" && bg === "tool" && t("tool-foreground") !== t("foreground")) return;
      expect(contrastRatio(t(fg), t(bg))).toBeGreaterThanOrEqual(4.5);
    });
  },
);

// Light only in V1: no dark: classes, and dark: cannot follow the system setting.
describe("light only", () => {
  const componentDir = join(uiRoot, "src", "components");
  it.each(readdirSync(componentDir))("%s has no dark: classes", (file) => {
    expect(readFileSync(join(componentDir, file), "utf8")).not.toMatch(/\bdark:/);
  });
  it("pins the dark variant to a .dark class", () => {
    expect(themeCss).toMatch(/@custom-variant dark \(&:where\(\.dark, \.dark \*\)\);/);
  });
});

// Components use theme tokens, never raw hex values (AGENTS.md, UI standards).
describe("no raw hex colours outside tokens.css", () => {
  const roots = [
    join(uiRoot, "src"),
    ...["app", "pages"].map((name) => join(repoRoot, "apps", name, "app")),
    join(repoRoot, "apps", "docs", "src"),
  ];

  function files(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return files(path);
      return /\.(tsx?|css|astro)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [path]
        : [];
    });
  }

  const sources = roots.flatMap(files);

  it("finds source files to scan", () => {
    expect(sources.length).toBeGreaterThan(10);
  });

  it.each(sources.map((path) => [path.slice(repoRoot.length + 1), path]))("%s", (_name, path) => {
    const hex = readFileSync(path, "utf8").match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect(hex).toEqual([]);
  });
});

// The dashboard's ink sidebar and its menus (.ink-panel), rows' fills included.
describe("ink panel", () => {
  const ink = declarations(/\.ink-panel\s*{([^}]*)}/);
  const token = (name: string) => resolve(ink, name);
  const row = (alpha: number) => over(token("foreground"), alpha, token("sidebar"));

  it("only changes tokens that exist, but for its two line colours", () => {
    const own = [...ink.keys()].filter((name) => !rootDecls.has(name));
    expect(own).toEqual(["guide", "guide-cross"]);
  });

  it.each([
    ["foreground", "sidebar"],
    ["muted-foreground", "sidebar"],
    ["subtle-foreground", "sidebar"],
    ["destructive", "sidebar"],
    ["popover-foreground", "popover"],
    ["muted-foreground", "popover"],
    ["accent-foreground", "accent"],
    ["muted-foreground", "accent"],
  ])("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrastRatio(token(fg), token(bg))).toBeGreaterThanOrEqual(4.5);
  });

  // Hovered rows (bg-foreground/10) and the open one (bg-foreground/14).
  it.each([0.1, 0.14])("text on a row filled at %s is at least 4.5:1", (alpha) => {
    for (const fg of ["foreground", "muted-foreground", "subtle-foreground"]) {
      expect(contrastRatio(token(fg), row(alpha))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the focus outline is at least 3:1", () => {
    expect(contrastRatio(token("ring"), token("sidebar"))).toBeGreaterThanOrEqual(3);
  });
});

// The renderer ships to every visitor's browser. ARCHITECTURE.md (performance budgets):
// client components never import modules that build Zod schemas. This follows every
// runtime import from the renderer, through ui and core, and fails if Zod is reachable.
// Type-only imports are erased by the compiler, so they are allowed.

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const ui = resolve(here, "..");
const coreRoot = resolve(here, "../../../core");
const coreExports: Record<string, string> = JSON.parse(
  readFileSync(join(coreRoot, "package.json"), "utf8"),
).exports;

// `import x from "y"`, `import { a, type b } from "y"`, `export { a } from "y"`, `import "y"`,
// `import("y")`. Group 1 is "type " for a type-only import or export.
const IMPORT =
  /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;

function runtimeImports(file: string): string[] {
  const src = readFileSync(file, "utf8");
  const out: string[] = [];
  for (const m of src.matchAll(IMPORT)) {
    const spec = m[2] ?? m[3];
    if (spec && !m[1]) out.push(spec);
  }
  return out;
}

function tryFile(base: string): string {
  for (const ext of ["", ".tsx", ".ts"]) {
    try {
      readFileSync(base + ext);
      return base + ext;
    } catch {}
  }
  throw new Error(`Cannot resolve ${base}`);
}

/** A file path for our own modules, or the package name for anything else. */
function resolveSpec(from: string, spec: string): { file: string } | { pkg: string } {
  if (spec.startsWith(".")) return { file: tryFile(resolve(dirname(from), spec)) };
  if (spec.startsWith("@papertwig/ui/")) {
    return { file: tryFile(join(ui, spec.slice("@papertwig/ui/".length))) };
  }
  if (spec === "@papertwig/core" || spec.startsWith("@papertwig/core/")) {
    const key = spec === "@papertwig/core" ? "." : `./${spec.slice("@papertwig/core/".length)}`;
    const target = coreExports[key];
    if (!target) throw new Error(`core does not export ${spec}`);
    return { file: join(coreRoot, target) };
  }
  return {
    pkg: spec.startsWith("@")
      ? spec.split("/").slice(0, 2).join("/")
      : (spec.split("/")[0] ?? spec),
  };
}

function reachable(entry: string): { files: Set<string>; packages: Map<string, string> } {
  const files = new Set<string>();
  const packages = new Map<string, string>();
  const queue = [entry];
  while (queue.length > 0) {
    const file = queue.pop() as string;
    if (files.has(file)) continue;
    files.add(file);
    for (const spec of runtimeImports(file)) {
      const r = resolveSpec(file, spec);
      if ("file" in r) queue.push(r.file);
      else if (!packages.has(r.pkg)) packages.set(r.pkg, file);
    }
  }
  return { files, packages };
}

describe("public form renderer imports", () => {
  const entry = join(here, "form-renderer.tsx");
  const { files, packages } = reachable(entry);

  it("never reaches Zod or core's root (which builds Zod schemas)", () => {
    expect(packages.get("zod"), "zod imported").toBeUndefined();
    expect([...files].filter((f) => f === join(coreRoot, "src/index.ts"))).toEqual([]);
    expect(
      [...files].filter((f) => f.startsWith(coreRoot)).map((f) => f.slice(coreRoot.length)),
    ).toEqual(
      expect.not.arrayContaining([
        "/src/form.ts",
        "/src/form-questions.ts",
        "/src/form-answers.ts",
      ]),
    );
  });

  it("follows the whole graph (the parser sees the lazy and core imports)", () => {
    const names = [...files].map((f) => f.slice(f.lastIndexOf("/") + 1));
    expect(names).toEqual(
      expect.arrayContaining([
        "date-question.tsx",
        "signature-question.tsx",
        "form-logic.ts",
        "form-check.ts",
      ]),
    );
    expect([...packages.keys()]).toEqual(
      expect.arrayContaining(["react-day-picker", "libphonenumber-js", "signature_pad"]),
    );
  });

  it("catches a runtime import of Zod or core's root", () => {
    expect(runtimeImports(join(coreRoot, "src/form-answers.ts"))).toContain("zod");
    const typeOnly =
      'import type { Question } from "@papertwig/core";\nimport { a, type b } from "x";';
    expect(
      typeOnly
        .matchAll(IMPORT)
        .toArray()
        .map((m) => [Boolean(m[1]), m[2]]),
    ).toEqual([
      [true, "@papertwig/core"],
      [false, "x"],
    ]);
  });
});

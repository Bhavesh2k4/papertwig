import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// secrets/<worker>/.env.example is committed, so it must list names with no values.
const secretsDir = fileURLToPath(new URL("../../../secrets", import.meta.url));
const workers = readdirSync(secretsDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

describe("secrets/*/.env.example", () => {
  it("exists for every Worker and the scripts", () => {
    expect(workers).toEqual(["app", "jobs", "pages", "scripts"]);
  });

  it.each(workers)("%s holds names only", (worker) => {
    const lines = readFileSync(`${secretsDir}/${worker}/.env.example`, "utf8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === "" || trimmed.startsWith("#")) continue;
      expect(trimmed).toMatch(/^[A-Z][A-Z0-9_]*=$/);
    }
  });
});

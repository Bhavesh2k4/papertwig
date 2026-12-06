import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// secrets/.env.example is committed, so it must list names with no values. The folder
// holds only it and the git-ignored .env.
const secretsDir = fileURLToPath(new URL("../../../secrets", import.meta.url));

describe("secrets/.env.example", () => {
  it("is the only committed file in secrets/", () => {
    const entries = readdirSync(secretsDir).filter((name) => name !== ".env");
    expect(entries).toEqual([".env.example"]);
  });

  it("holds names only", () => {
    const lines = readFileSync(`${secretsDir}/.env.example`, "utf8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed === "" || trimmed.startsWith("#")) continue;
      expect(trimmed).toMatch(/^[A-Z][A-Z0-9_]*=$/);
    }
  });
});

import { describe, expect, test } from "vitest";
import { workerName } from "./worker-name.ts";

describe("workerName", () => {
  test("preview gets its own Worker", () => {
    expect(workerName("papertwig-app", "preview")).toBe("papertwig-app-preview");
  });

  test("production, dev and type generation use the base name", () => {
    for (const mode of ["production", "development", undefined]) {
      expect(workerName("papertwig-app", mode)).toBe("papertwig-app");
    }
  });

  test("an unknown mode throws instead of falling back to production", () => {
    for (const mode of ["prod", "Preview", "staging", ""]) {
      expect(() => workerName("papertwig-app", mode)).toThrow(/Unknown build mode/);
    }
  });
});

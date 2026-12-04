import { expect, test } from "vitest";

// Deliberately failing, to prove CI blocks on a failing test. Reverted right after.
test("CI proof: this must fail", () => {
  expect(1 + 1).toBe(3);
});

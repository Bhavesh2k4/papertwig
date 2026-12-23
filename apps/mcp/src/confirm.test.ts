import { describe, expect, it } from "vitest";
import { canonical } from "./confirm.ts";

describe("canonical", () => {
  it("gives the same text whatever the key order, and drops undefined", () => {
    expect(canonical({ b: 1, a: { d: [2, "x"], c: undefined } })).toBe(
      canonical({ a: { d: [2, "x"] }, b: 1 }),
    );
    expect(canonical({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it("keeps array order and tells values apart", () => {
    expect(canonical(["a", "b"])).not.toBe(canonical(["b", "a"]));
    expect(canonical({ a: "1" })).not.toBe(canonical({ a: 1 }));
    expect(canonical({ a: null })).toBe('{"a":null}');
  });
});

import { describe, expect, it } from "vitest";
import { savedAnswers } from "./saved-answers.ts";

function box() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
}
const DAY = 24 * 60 * 60 * 1000;

describe("savedAnswers", () => {
  it("gives back what was typed, for this form only", () => {
    const b = box();
    savedAnswers("contact", "v1", () => b).save({ answers: { q1: "Ada" }, page: 2 });
    expect(savedAnswers("contact", "v1", () => b).load()).toEqual({
      answers: { q1: "Ada" },
      page: 2,
    });
    expect(savedAnswers("other", "v1", () => b).load()).toBeNull();
  });

  it("forgets after a week, after a new version, when broken, and when cleared", () => {
    const b = box();
    let now = 0;
    const at = (version: string) =>
      savedAnswers(
        "contact",
        version,
        () => b,
        () => now,
      );
    at("v1").save({ answers: {}, page: 0 });
    now = 6 * DAY;
    expect(at("v1").load()).not.toBeNull();
    now = 7 * DAY;
    expect(at("v1").load()).toBeNull();
    expect(b.kept.size).toBe(0);

    at("v1").save({ answers: {}, page: 0 });
    expect(at("v2").load()).toBeNull();
    for (const bad of ["{", "[]", '{"version":"v1"}']) {
      b.kept.set("papertwig:answers:contact", bad);
      expect(at("v1").load()).toBeNull();
    }
    at("v1").save({ answers: {}, page: 0 });
    at("v1").clear();
    expect(b.kept.size).toBe(0);
  });

  it("does nothing in a browser that blocks storage", () => {
    const s = savedAnswers("contact", "v1", () => {
      throw new Error("blocked");
    });
    s.save({ answers: {}, page: 0 });
    s.clear();
    expect(s.load()).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  choicesOf,
  choiceText,
  dateText,
  earliestToday,
  groupedText,
  isWeekend,
  numberText,
  pickWords,
} from "./form-format.ts";
import type { Question } from "./form-questions.ts";
import { OTHER_ID, otherAnswer } from "./form-rules.ts";

const options = [
  { id: "a", label: "Apple" },
  { id: "b", label: "Banana" },
  { id: "c", label: "Cherry" },
];
const q = (extra: object) => ({ id: "q", label: "Q", required: false, ...extra }) as Question;

describe("numbers", () => {
  it.each([
    [1000, "₹", "₹1,000"],
    [-1000.5, "$", "-$1,000.5"],
    [1000, "kg", "1,000 kg"],
    [50, "%", "50%"],
    [0, "people", "0 people"],
  ])("%s with %s reads %s", (n, unit, text) => {
    expect(numberText(n, unit)).toBe(text);
  });

  it("stays as typed without a unit: it may be a year", () => {
    expect(numberText(2026)).toBe("2026");
    expect(groupedText(2026)).toBe("2,026");
  });
});

describe("dates", () => {
  it("reads as a day, and anything else as it is", () => {
    expect(dateText("2026-12-01")).toBe("1 December 2026");
    expect(dateText("soon")).toBe("soon");
  });

  it("knows a weekend, whatever the time zone", () => {
    expect(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"].map(isWeekend)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it("never calls today past, anywhere on earth", () => {
    const here = new Date().toISOString().slice(0, 10);
    expect(earliestToday() <= here).toBe(true);
  });
});

describe("how many to pick", () => {
  it.each([
    [{}, null],
    [{ minPicks: 1 }, null],
    [{ minPicks: 2 }, "Pick at least 2"],
    [{ maxPicks: 3 }, "Pick up to 3"],
    [{ minPicks: 1, maxPicks: 3 }, "Pick up to 3"],
    [{ minPicks: 2, maxPicks: 3 }, "Pick 2 to 3"],
    [{ minPicks: 2, maxPicks: 2 }, "Pick 2"],
  ])("%j reads %s", (limits, words) => {
    expect(pickWords(q({ type: "multiple_choice", options, ...limits }))).toBe(words);
    expect(pickWords(q({ type: "picture_choice", multiple: true, options, ...limits }))).toBe(
      words,
    );
  });

  it("says nothing where only one can be picked", () => {
    expect(
      pickWords(q({ type: "picture_choice", multiple: false, options, maxPicks: 2 })),
    ).toBeNull();
    expect(pickWords(q({ type: "single_choice", options }))).toBeNull();
  });
});

describe("choices", () => {
  const one = q({ type: "single_choice", options, other: true });

  it("has “Other” last, where it is on", () => {
    expect(choicesOf(one).map((c) => c.id)).toEqual(["a", "b", "c", OTHER_ID]);
    expect(choicesOf(q({ type: "single_choice", options }))).toEqual(options);
    expect(choicesOf(q({ type: "email" }))).toEqual([]);
  });

  it("reads an answer as its label, or as what was typed", () => {
    expect(choiceText(one, "b")).toBe("Banana");
    expect(choiceText(one, otherAnswer("Podcast"))).toBe("Podcast");
  });
});

// What each question's own settings (owner, 2026-12-26) do on the way from the form to the
// owner's inbox: "Other", units, blocked days and how many to pick.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormDefinition } from "./form.ts";
import { FormDefinition as Schema } from "./form.ts";
import { buildAnswerValidator } from "./form-answers.ts";
import { answerProblem } from "./form-check.ts";
import { changeType, pasteOptions, replaceQuestion } from "./form-edit.ts";
import { walk } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";
import { recall } from "./form-recall.ts";
import { OTHER_ID, otherAnswer } from "./form-rules.ts";
import { answerSummary } from "./inbox.ts";
import { answerCell } from "./response-export.ts";

const options = [
  { id: "a", label: "Apple" },
  { id: "b", label: "Banana" },
  { id: "c", label: "Cherry" },
];
const q = <T extends Question["type"]>(type: T, extra: object = {}) =>
  ({ id: "q", label: "Q", required: false, type, ...extra }) as Extract<Question, { type: T }>;

/** What the browser says; the server must agree. */
function problem(question: Question, value: unknown): string | null {
  const said = answerProblem(question, value);
  const r = buildAnswerValidator({ layout: "steps", questions: [question] }).safeParse({
    [question.id]: value,
  });
  expect(r.success ? null : r.error.issues[0]?.message).toBe(said);
  return said;
}

describe("“Other”", () => {
  const one = q("single_choice", { options, other: true });
  const many = q("multiple_choice", { options, other: true, maxPicks: 2 });
  const podcast = otherAnswer("Podcast");

  it("takes what was typed, but not nothing, and only where it is on", () => {
    expect(problem(one, podcast)).toBeNull();
    expect(problem(one, otherAnswer("  "))).toBe("Type your answer beside “Other”.");
    expect(problem(q("single_choice", { options }), podcast)).not.toBeNull();
  });

  it("counts as one of the picks", () => {
    expect(problem(many, ["a", podcast])).toBeNull();
    expect(problem(many, ["a", "b", podcast])).not.toBeNull();
    expect(problem(many, [podcast, otherAnswer("Radio")])).toBe("Pick each option once.");
  });

  it("is one choice to logic, whatever was typed, and its words are shown again", () => {
    const def: FormDefinition = {
      layout: "steps",
      questions: [
        one,
        {
          ...q("short_text"),
          id: "why",
          label: "Why {{q:q}}?",
          showIf: {
            match: "all",
            conditions: [{ left: { answer: "q" }, op: "any_of", value: [OTHER_ID] }],
          },
        },
      ],
    };
    expect(Schema.safeParse(def).success).toBe(true);
    const other = walk(def, { q: podcast });
    expect(other.path).toContain("why");
    expect(recall("Why {{q:q}}?", def, other)).toBe("Why Podcast?");
    expect(walk(def, { q: "a" }).path).not.toContain("why");
    // Switched off, the check of it stays for the owner to fix, as for any deleted option.
    const off = replaceQuestion(def, q("single_choice", { options }));
    expect(JSON.stringify(off)).not.toContain(OTHER_ID);
    expect(Schema.safeParse(off).error?.issues.map((i) => i.message)).toEqual([
      "Pick at least one option.",
    ]);
  });

  it("reads as “Other: …” in the inbox and the export", () => {
    expect(answerSummary(one, podcast)).toBe("Other: Podcast");
    expect(answerCell(many, ["a", podcast], new Map())).toContain("Other: Podcast");
  });

  it("stays between single and multiple choice, and nowhere else", () => {
    const def: FormDefinition = { layout: "steps", questions: [{ ...one, shuffle: true }] };
    expect(changeType(def, "q", "multiple_choice").questions[0]).toMatchObject({
      other: true,
      shuffle: true,
    });
    expect(changeType(def, "q", "dropdown").questions[0]).not.toHaveProperty("other");
  });
});

describe("limits", () => {
  it("say the number with its unit, and an export keeps it plain", () => {
    const price = q("number", { integer: false, min: 1000, unit: "₹" });
    expect(problem(price, 5)).toBe("Enter ₹1,000 or more.");
    expect(answerSummary(price, 2500)).toBe("₹2,500");
    expect(answerCell(price, 2500, new Map())).toBe("2500");
  });

  it("stop too few and too many pictures", () => {
    const pictures = q("picture_choice", { options, multiple: true, minPicks: 2, maxPicks: 2 });
    expect(problem(pictures, ["a", "b"])).toBeNull();
    expect(problem(pictures, ["a"])).not.toBeNull();
    expect(problem(pictures, ["a", "b", "c"])).not.toBeNull();
  });

  describe("days", () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date("2026-12-28T06:00:00Z"), toFake: ["Date"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("refuses past days, but not a today that is still yesterday in UTC", () => {
      const day = q("date", { noPast: true });
      expect(problem(day, "2026-12-26")).toBe("Pick today or a later day.");
      expect(problem(day, "2026-12-27")).toBeNull();
    });

    it("refuses weekends, and names the first day in words", () => {
      expect(problem(q("date", { noWeekends: true }), "2027-01-02")).toBe(
        "Pick a day from Monday to Friday.",
      );
      expect(problem(q("date", { min: "2027-01-01" }), "2026-12-31")).toBe(
        "Pick 1 January 2027 or later.",
      );
    });
  });
});

describe("a pasted list", () => {
  const fresh = [
    { id: "o1", label: "Option 1" },
    { id: "o2", label: "Option 2" },
  ];

  it("fills options nobody has named, keeping their ids, then adds the rest", () => {
    expect(pasteOptions(fresh, "Red\r\n\n  Green \nRed\nBlue\tsky", 50)).toEqual({
      items: [
        { id: "o1", label: "Red" },
        { id: "o2", label: "Green" },
        { id: "o3", label: "Blue sky" },
      ],
      left: 0,
    });
  });

  it("leaves named options alone and skips what is there already", () => {
    expect(pasteOptions(options, "Banana\nDate", 50).items.map((o) => o.label)).toEqual([
      "Apple",
      "Banana",
      "Cherry",
      "Date",
    ]);
  });

  it("stops at the most the question takes and says how many were left out", () => {
    const { items, left } = pasteOptions(fresh, "1\n2\n3\n4\n5", 3);
    expect(items).toHaveLength(3);
    expect(left).toBe(2);
  });

  it("cuts a line longer than an option can be", () => {
    expect(pasteOptions([], "x".repeat(500), 50).items[0]?.label).toHaveLength(200);
  });
});

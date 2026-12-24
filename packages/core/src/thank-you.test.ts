import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form.ts";
import type { EmailRun } from "./form-access.ts";
import { fillThankYou, unlinked } from "./thank-you.ts";

const def = (subject: string, body: EmailRun[][]): FormDefinition => ({
  layout: "single",
  questions: [
    { id: "name", type: "short_text", label: "Your name", required: false },
    {
      id: "plan",
      type: "single_choice",
      label: "Plan for {{q:name}}",
      required: false,
      options: [
        { id: "a", label: "Small" },
        { id: "b", label: "Large" },
      ],
    },
    { id: "why", type: "long_text", label: "Why?", required: false },
  ],
  settings: { thankYou: { on: true, subject, body } },
});
const fill = (subject: string, body: EmailRun[][], answers: Record<string, unknown>) =>
  fillThankYou(def(subject, body), { formName: "Survey", answers });

describe("fillThankYou", () => {
  it("fills in the form's name and one answer, each with its look", () => {
    const out = fill(
      "{{form}}: hello {{q:name}}",
      [
        [{ text: "Hi {{q:name}}, about " }, { text: "{{form}}", bold: true }],
        [],
        [{ text: "Plan: {{q:plan}}" }],
      ],
      { name: "Ada", plan: "b" },
    );
    expect(out.subject).toBe("Survey: hello Ada");
    expect(out.body.map((l) => l.map((r) => r.text).join(""))).toEqual([
      "Hi Ada, about Survey",
      "",
      "Plan: Large",
    ]);
    expect(out.body[0]?.at(-1)).toEqual({ text: "Survey", bold: true });
  });

  it("leaves out an answer nobody gave, and a question that is gone", () => {
    const out = fill("Hi {{q:name}}{{q:gone}}", [[{ text: "{{q:gone}}{{q:name}}!" }]], {});
    expect(out).toEqual({ subject: "Hi ", body: [[{ text: "!" }]] });
  });

  it("puts all answers on lines of their own, in the form's order, unanswered ones out", () => {
    const out = fill("{{answers}}x", [[{ text: "You said: {{answers}} Bye" }]], {
      why: "Because",
      name: "Ada",
    });
    expect(out.subject).toBe("x");
    expect(out.body).toEqual([
      [{ text: "You said: " }],
      [{ text: "Your name", bold: true }],
      [{ text: "Ada" }],
      [],
      [{ text: "Why?", bold: true }],
      [{ text: "Because" }],
      [{ text: " Bye" }],
    ]);
  });

  it("breaks web addresses a visitor typed, in answers and in labels that recall them", () => {
    const out = fill("s", [[{ text: "{{q:name}}" }], [{ text: "{{answers}}" }]], {
      name: "https://evil.example",
      plan: "a",
    });
    const text = JSON.stringify(out.body);
    expect(text).not.toContain("://e");
    expect(text).not.toContain("evil.example");
  });

  it("does not fill in what an answer itself says, and cuts a long one", () => {
    const out = fill("s", [[{ text: "{{q:why}}" }]], { why: "{{answers}}", name: "Ada" });
    expect(out.body).toEqual([[{ text: "{{answers}}" }]]);
    const long = fill("s", [[{ text: "{{q:why}}" }]], { why: "x".repeat(5000) });
    expect(long.body[0]?.[0]?.text).toHaveLength(1000);
  });
});

it("unlinked leaves numbers and sentences readable", () => {
  expect(unlinked("3.5 kg. Done")).toBe("3.5 kg. Done");
  expect(unlinked("www.x.com")).toBe("www.\u200bx.\u200bcom");
});

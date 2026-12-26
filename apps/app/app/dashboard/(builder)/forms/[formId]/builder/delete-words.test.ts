import type { FormDefinition, Rule } from "@papertwig/core";
import { deleteItem, deleteQuestion } from "@papertwig/core/form-edit";
import { describe, expect, it } from "vitest";
import { endingGoes, itemGoes, questionGoes } from "./delete-words";

const yes: Rule["when"] = {
  match: "all",
  conditions: [{ left: { answer: "a" }, op: "answered" }],
};
const leads = (rules: Rule[], titles: string[]): FormDefinition => ({
  layout: "steps",
  questions: [
    { id: "a", type: "short_text", label: "A", required: false, rules },
    { id: "b", type: "short_text", label: "B", required: false },
  ],
  endings: titles.map((title, k) => ({ id: `e${k}`, title })),
});

describe("what deleting an ending says, and does", () => {
  const jump = { ending: "e0" };
  const say = (def: FormDefinition) => {
    const [first] = def.endings ?? [];
    if (!first) throw new Error("an ending");
    return {
      says: endingGoes(def, first),
      left: deleteItem(def, { kind: "ending", id: "e0" }).questions[0]?.rules,
    };
  };

  it("sends its rules to the ending that is left", () => {
    const { says, left } = say(leads([{ when: yes, jump }, { jump }], ["Bye", "Thanks"]));
    expect(says).toBe("“Bye” goes. Rules that lead to it go to “Thanks” instead.");
    expect(left).toEqual([{ when: yes, jump: { ending: "e1" } }, { jump: { ending: "e1" } }]);
  });

  it("without another ending, keeps the rules to be fixed; an else goes on", () => {
    const { says, left } = say(leads([{ when: yes, jump }, { jump }], ["Bye"]));
    expect(says).toBe(
      "“Bye” goes. Rules that lead to it stay, for you to fix before you publish. " +
        "Where “Else” leads to it, people go to the next question.",
    );
    expect(left).toEqual([{ when: yes }]);
  });

  it("says nothing about rules when none leads there", () => {
    expect(say(leads([{ when: yes, jump: { question: "b" } }], ["Bye"])).says).toBe("“Bye” goes.");
  });
});

describe("what deleting a question says, and does", () => {
  const say = (def: FormDefinition) => {
    const [first] = def.questions;
    if (!first) throw new Error("a question");
    return { says: questionGoes(def, first), left: deleteQuestion(def, "a") };
  };
  const goes = "“A” goes. Rules that use its answer stay, for you to fix before you publish.";

  it("says so when its answer is also taken out of text", () => {
    const { says, left } = say(leads([], ["Thanks {{q:a}}"]));
    expect(says).toBe(`${goes} It's also taken out of your text.`);
    expect(left.endings?.[0]?.title).toBe("Thanks");
    // Another question's answer in the text is not this one's.
    expect(say(leads([], ["Thanks {{q:b}}"])).says).toBe(goes);
  });
});

describe("what deleting a hidden field or a variable says, and does", () => {
  const def = leads([], ["Bye"]);

  it("says what becomes of its rules", () => {
    expect(itemGoes(def, { kind: "hidden", id: "src" }, 1)).toBe(
      "Used in 1 place. Rules that use it stay, for you to fix before you publish.",
    );
    expect(itemGoes(def, { kind: "var", id: "score" }, 2)).toBe(
      "Used in 2 places. Points and sums that change it go. " +
        "Rules that use it stay, for you to fix before you publish.",
    );
  });

  it("says so when it is also taken out of text", () => {
    const text = leads([], ["You scored {{v:score}} from {{h:src}}"]);
    for (const [ref, left] of [
      [{ kind: "var", id: "score" }, "You scored from {{h:src}}"],
      [{ kind: "hidden", id: "src" }, "You scored {{v:score}} from"],
    ] as const) {
      expect(itemGoes(text, ref, 1)).toContain(" It's also taken out of your text.");
      expect(deleteItem(text, ref).endings?.[0]?.title).toBe(left);
    }
    // Another one's name in the text is not this one's.
    expect(itemGoes(text, { kind: "var", id: "src" }, 1)).not.toContain("text");
  });
});

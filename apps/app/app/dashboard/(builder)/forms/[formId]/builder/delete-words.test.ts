import type { FormDefinition, Rule } from "@papertwig/core";
import { deleteItem } from "@papertwig/core/form-edit";
import { describe, expect, it } from "vitest";
import { endingGoes, itemGoes } from "./delete-words";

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

it("says what becomes of a hidden field's and a variable's rules", () => {
  expect(itemGoes("hidden", 1)).toBe(
    "Used in 1 place. Rules that use it stay, for you to fix before you publish.",
  );
  expect(itemGoes("var", 2)).toBe(
    "Used in 2 places. Points and sums that change it go. " +
      "Rules that use it stay, for you to fix before you publish.",
  );
});

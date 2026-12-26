// What the builder says before it deletes something rules use. It has to say what deleteItem
// (core's form-edit) then does; delete-words.test.ts holds the two together.

import type { FormDefinition, Question } from "@papertwig/core";

const STAY = "stay, for you to fix before you publish.";

export function questionGoes(draft: FormDefinition, { id, label }: Question): string {
  const inText = JSON.stringify(draft).includes(`{{q:${id}}}`);
  return [
    `“${label}” goes.`,
    `Rules that use its answer ${STAY}`,
    inText ? "It's also taken out of your text." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export function endingGoes(
  draft: FormDefinition,
  ending: NonNullable<FormDefinition["endings"]>[number],
): string {
  const goes = `“${ending.title}” goes.`;
  const there = draft.questions
    .flatMap((q) => q.rules ?? [])
    .filter((r) => r.jump && "ending" in r.jump && r.jump.ending === ending.id);
  if (!there.length) return goes;
  const other = draft.endings?.find((e) => e.id !== ending.id);
  if (other) return `${goes} Rules that lead to it go to “${other.title}” instead.`;
  return [
    goes,
    there.some((r) => r.when) ? `Rules that lead to it ${STAY}` : "",
    there.some((r) => !r.when) ? "Where “Else” leads to it, people go to the next question." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/** For a hidden field or variable used in `uses` places. */
export function itemGoes(
  draft: FormDefinition,
  { kind, id }: { kind: "hidden" | "var"; id: string },
  uses: number,
): string {
  const inText = JSON.stringify(draft).includes(`{{${kind === "var" ? "v" : "h"}:${id}}}`);
  return [
    `Used in ${uses} ${uses === 1 ? "place" : "places"}.`,
    kind === "var" ? "Points and sums that change it go." : "",
    `Rules that use it ${STAY}`,
    inText ? "It's also taken out of your text." : "",
  ]
    .filter(Boolean)
    .join(" ");
}

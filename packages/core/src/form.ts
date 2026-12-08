// A form's definition: what the builder saves as a draft and what publish freezes into a
// version. Logic (rules, jumps, endings) joins it in slice 2. Publish adds its own checks
// (at least one question, file sizes within the workspace's plan) in slice 5.

import { z } from "zod";
import { Question } from "./form-questions.ts";
import { FORM_LIMITS, LAYOUTS, type QuestionType } from "./form-rules.ts";

export const FormDefinition = z
  .strictObject({
    layout: z.enum(LAYOUTS),
    questions: z
      .array(Question)
      .max(FORM_LIMITS.questions, `Use ${FORM_LIMITS.questions} questions or fewer.`),
  })
  .superRefine((def, ctx) => {
    const seen = new Set<string>();
    def.questions.forEach((q, i) => {
      if (seen.has(q.id)) {
        ctx.addIssue({
          code: "custom",
          message: "Question ids must be unique.",
          path: ["questions", i, "id"],
        });
      }
      seen.add(q.id);
    });
    if (jsonBytes(def) > FORM_LIMITS.definitionBytes) {
      ctx.addIssue({ code: "custom", message: "This form is too large to save." });
    }
  });
export type FormDefinition = z.infer<typeof FormDefinition>;

/** Size of a value as UTF-8 JSON; Infinity if it cannot be turned into JSON. */
export function jsonBytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? 0 : new TextEncoder().encode(json).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

// Compile-time check that the schemas and QUESTION_TYPES list the same types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const typesMatch: Same<Question["type"], QuestionType> = true;
void typesMatch;

// A form's definition: what the builder saves as a draft and what publish freezes into a
// version. Logic lives on the questions (showIf, rules) plus the form's hidden fields,
// variables and endings; form-logic-schema.ts checks it. Publish adds its own checks
// (at least one question, file sizes within the workspace's plan) in slice 5.

import { z } from "zod";
import { checkLogic } from "./form-logic-schema.ts";
import { FormItemId, Help, line, Question } from "./form-questions.ts";
import { jsonBytes, FORM_LIMITS as L, LAYOUTS, type QuestionType } from "./form-rules.ts";

const Section = z.strictObject({ id: FormItemId, title: line(L.labelChars), description: Help });
/** Filled from the form's link (?id=value) and stored with the response. */
const HiddenField = z.strictObject({ id: FormItemId });
/** A number the rules calculate, such as a quiz score. */
const Variable = z.strictObject({
  id: FormItemId,
  initial: z
    .number()
    .refine(
      (n) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER,
      "Number too large.",
    ),
});
/** A closing screen. A jump picks one; otherwise the first one shows. */
const Ending = z.strictObject({ id: FormItemId, title: line(L.labelChars), body: Help });

const capped = <T extends z.ZodType>(item: T, max: number, what: string) =>
  z.array(item).max(max, `Use ${max} ${what} or fewer.`).optional();

const FormShape = z.strictObject({
  layout: z.enum(LAYOUTS),
  questions: z.array(Question).max(L.questions, `Use ${L.questions} questions or fewer.`),
  sections: capped(Section, L.sections, "sections"),
  hiddenFields: capped(HiddenField, L.hiddenFields, "hidden fields"),
  variables: capped(Variable, L.variables, "variables"),
  endings: capped(Ending, L.endings, "endings"),
});

/**
 * What the builder may save: the right shape, unique ids, within the size cap. Its logic
 * may be broken while the owner edits (owner, slice 4: allow and flag); formProblems lists
 * what is wrong, and publish needs a FormDefinition.
 */
export const FormDraft = FormShape.superRefine((def, ctx) => {
  shapeChecks(def, ctx);
});

export const FormDefinition = FormShape.superRefine((def, ctx) => {
  if (!shapeChecks(def, ctx)) return;
  checkLogic(def, ctx);
  pictureChecks(def, ctx);
});

export const pictureMissing = (option: number) => `Add a picture to option ${option}.`;

/** Every picture-choice option has its picture before the form can be published. */
function pictureChecks(def: z.infer<typeof FormShape>, ctx: z.RefinementCtx) {
  def.questions.forEach((q, i) => {
    if (q.type !== "picture_choice") return;
    q.options.forEach((o, j) => {
      if (!o.imageId) {
        ctx.addIssue({
          code: "custom",
          message: pictureMissing(j + 1),
          path: ["questions", i, "options", j, "imageId"],
        });
      }
    });
  });
}
export type FormDefinition = z.infer<typeof FormDefinition>;

/** Returns false when the form is too large, so the logic is not walked. */
function shapeChecks(def: z.infer<typeof FormShape>, ctx: z.RefinementCtx): boolean {
  // Questions, hidden fields and variables share one set of names, so a reference or
  // {{recall}} can never mean two things. Sections and endings have their own.
  unique(
    [
      ...def.questions.map((q, i) => ({ id: q.id, path: ["questions", i, "id"] })),
      ...(def.hiddenFields ?? []).map((h, i) => ({ id: h.id, path: ["hiddenFields", i, "id"] })),
      ...(def.variables ?? []).map((v, i) => ({ id: v.id, path: ["variables", i, "id"] })),
    ],
    ctx,
  );
  unique(
    (def.sections ?? []).map((s, i) => ({ id: s.id, path: ["sections", i, "id"] })),
    ctx,
  );
  unique(
    (def.endings ?? []).map((e, i) => ({ id: e.id, path: ["endings", i, "id"] })),
    ctx,
  );
  if (jsonBytes(def) > L.definitionBytes) {
    ctx.addIssue({ code: "custom", message: "This form is too large to save." });
    return false;
  }
  return true;
}

export type FormProblem = { path: (string | number)[]; message: string };

/** What stops a saved draft from being published: today, its logic. Empty when none. */
export function formProblems(draft: FormDefinition): FormProblem[] {
  const result = FormDefinition.safeParse(draft);
  if (result.success) return [];
  return result.error.issues.map((i) => ({
    path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
    message: i.message,
  }));
}

function unique(items: { id: string; path: (string | number)[] }[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  for (const { id, path } of items) {
    if (seen.has(id)) ctx.addIssue({ code: "custom", message: "Ids must be unique.", path });
    seen.add(id);
  }
}

// Compile-time check that the schemas and QUESTION_TYPES list the same types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const typesMatch: Same<Question["type"], QuestionType> = true;
void typesMatch;

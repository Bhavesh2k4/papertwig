// The server's check of one submission (ARCHITECTURE.md, Submit). It never trusts which
// questions the client says it showed: it reads the answers, walks the logic with the same
// walk() the renderer uses, and validates against that path. Hidden or skipped questions
// are never required, and their answers are dropped.

import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import { type Answers, buildAnswerValidator, readAnswers } from "./form-answers.ts";
import { walk } from "./form-logic.ts";
import { hasControl } from "./form-questions.ts";
import { FORM_LIMITS as L } from "./form-rules.ts";

export type SubmissionIssue = { path: PropertyKey[]; message: string };

export type CheckedSubmission = {
  answers: Answers;
  hidden: Record<string, string>;
  path: string[];
  variables: Record<string, number>;
  ending: string | null;
};

export type SubmissionResult =
  | { success: true; data: CheckedSubmission }
  | { success: false; issues: SubmissionIssue[] };

// The renderer prepares hidden values with hiddenFromLink, so a value breaking these
// rules did not come from our page and is refused. Keys the form lacks are dropped.
const HiddenValue = z
  .string()
  .max(L.hiddenChars)
  .refine((s) => !hasControl(s, false), "Remove control characters.");
const HiddenInput = z.record(z.string(), z.unknown()).optional();

export function checkSubmission(
  def: FormDefinition,
  input: { answers: unknown; hidden?: unknown },
): SubmissionResult {
  const issues: SubmissionIssue[] = [];
  const hidden: Record<string, string> = {};
  const rawHidden = HiddenInput.safeParse(input.hidden);
  if (!rawHidden.success) issues.push({ path: ["hidden"], message: "Send hidden fields as text." });
  for (const field of def.hiddenFields ?? []) {
    const raw = rawHidden.data;
    if (!raw || !Object.hasOwn(raw, field.id)) continue;
    const value = HiddenValue.safeParse(raw[field.id]);
    if (!value.success) issues.push({ path: ["hidden", field.id], message: "Invalid value." });
    else if (value.data.trim() !== "") hidden[field.id] = value.data.trim();
  }

  const route = walk(def, readAnswers(def, input.answers), hidden);
  const answers = buildAnswerValidator(def, new Set(route.path)).safeParse(input.answers);
  if (!answers.success) {
    for (const i of answers.error.issues) {
      issues.push({ path: ["answers", ...i.path], message: i.message });
    }
  }
  if (issues.length > 0 || !answers.success) return { success: false, issues };
  return {
    success: true,
    data: {
      answers: answers.data,
      hidden,
      path: route.path,
      variables: route.variables,
      ending: route.ending,
    },
  };
}

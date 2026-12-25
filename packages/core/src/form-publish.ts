// Publishing a form (Phase 3 slice 5). A draft may be saved half-finished (owner, slice
// 4: allow and flag); publishing needs a complete form that fits the workspace's plan.
// Server side: it builds Zod schemas.

import { z } from "zod";
import { FormDefinition, type FormProblem } from "./form.ts";
import { paidFeaturesUsed } from "./form-access.ts";
import { FormId, RESERVED_FORM_SLUGS } from "./form-meta.ts";
import type { FormKind } from "./form-templates.ts";
import { FEATURE_NAMES, PLANS, type PlanKey } from "./plans.ts";
import { waitlistProblems } from "./waitlist.ts";

export const PUBLISH_ERRORS = {
  empty: "Add at least one question before publishing.",
  reservedSlug: "This form's address is reserved. Make a new form and publish that one.",
} as const;

export const PublishFormInput = z.object({
  id: FormId,
  /** The revision the builder has saved; publishing a different one is a conflict. */
  revision: z.int().min(0),
});
export type PublishFormInput = z.infer<typeof PublishFormInput>;

const megabytes = (bytes: number) => `${Math.floor(bytes / (1024 * 1024))} MB`;

/**
 * What stops this draft from being published, with paths as formProblems gives them.
 * Empty when it can be published. Runs the full definition check, so the logic is sound.
 * `live`: see paidFeaturesUsed. A waitlist also needs an email question every visitor answers
 * (core waitlist.ts).
 */
export function publishProblems(
  draft: unknown,
  slug: string,
  plan: PlanKey,
  kind: FormKind = "form",
  live?: FormDefinition | null,
): FormProblem[] {
  const parsed = FormDefinition.safeParse(draft);
  if (!parsed.success) {
    return parsed.error.issues.map((i) => ({
      path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
      message: i.message,
    }));
  }
  const def = parsed.data;
  const problems: FormProblem[] = [];
  if (RESERVED_FORM_SLUGS.has(slug))
    problems.push({ path: [], message: PUBLISH_ERRORS.reservedSlug });
  if (def.questions.length === 0) problems.push({ path: [], message: PUBLISH_ERRORS.empty });
  else if (kind === "waitlist") problems.push(...waitlistProblems(def));
  const limit = PLANS[plan].limits.fileBytes;
  def.questions.forEach((q, i) => {
    if (q.type === "file_upload" && q.maxFileBytes > limit) {
      problems.push({
        path: ["questions", i, "maxFileBytes"],
        message: `Your plan allows files up to ${megabytes(limit)}. Lower the largest file size.`,
      });
    }
  });
  for (const { feature, path } of paidFeaturesUsed(def, plan, live)) {
    problems.push({
      path,
      message: `${FEATURE_NAMES[feature]} needs a paid plan.`,
    });
  }
  return problems;
}

// Inputs of the dashboard's form actions (Phase 3 slice 4): create, save draft, delete.
// Server side; the builder's client code uses form-edit.ts and form-rules.ts.

import { z } from "zod";
import { BOARD_PATHS } from "./feedback.ts";
import { FormDraft, type FormProblem } from "./form.ts";
import { FORM_TEMPLATES } from "./form-templates.ts";
import { FORM_SLUG_MAX, NAME_MAX, SLUG_PATTERN } from "./project-rules.ts";
import { TESTIMONIAL_PATHS } from "./testimonial.ts";

export const FORM_ERRORS = {
  notFound: "That form no longer exists.",
  projectNotFound: "That project no longer exists.",
  waitlistExists: "This project already has a waitlist.",
  conflict: "This form was changed in another tab or by someone else. Reload to see it.",
  invalid: "This draft could not be saved. Undo your last change and try again.",
} as const;

export { FORM_SLUG_MAX };

/**
 * Paths the pages Worker keeps for its own routes (`/api/health`, `/uploads`, `/files`,
 * `/submit`, `/verify`, embeds, the feedback board's (core BOARD_PATHS) and testimonials'
 * (TESTIMONIAL_PATHS). A form never gets one of these as its slug.
 */
export const RESERVED_FORM_SLUGS: ReadonlySet<string> = new Set([
  "api",
  "embed",
  "files",
  "submit",
  "uploads",
  "verify",
  "w",
  ...BOARD_PATHS,
  ...TESTIMONIAL_PATHS,
]);

export const FormName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer.`);

export const FormId = z.uuid(FORM_ERRORS.notFound);

export const CreateFormInput = z.object({
  projectId: z.uuid(FORM_ERRORS.projectNotFound),
  name: FormName,
  template: z.enum(FORM_TEMPLATES, "Pick what to start from."),
});

export const SaveDraftInput = z.object({
  id: FormId,
  /** The revision the builder last loaded or saved; a different one is a conflict. */
  revision: z.int().min(0),
  name: FormName,
  draft: FormDraft,
});
export type SaveDraftInput = z.infer<typeof SaveDraftInput>;

/**
 * Why a draft was refused, as the builder lists problems: paths inside the draft, or
 * ["name"] for the name. For a failed parse of SaveDraftInput, or of any input with `draft`
 * and `name` fields (the MCP draft tools, Phase 8b slice 4).
 */
export function refusedDraftProblems(error: z.ZodError): FormProblem[] {
  return error.issues
    .filter((i) => i.path[0] === "draft" || i.path[0] === "name")
    .map((i) => {
      const path = i.path.filter((p): p is string | number => typeof p !== "symbol");
      return { path: path[0] === "draft" ? path.slice(1) : path, message: i.message };
    });
}

export const DeleteFormInput = z.object({ id: FormId });

/**
 * A slug from a form's name: lower-case ASCII letters and digits joined by single hyphens,
 * accents dropped. "form" when nothing is left (a name in another script); "-form" added
 * to a reserved path. The database adds -2, -3 when the slug is taken in the project.
 */
export function formSlug(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, FORM_SLUG_MAX - 4)
    .replace(/-+$/, "");
  if (!slug || !SLUG_PATTERN.test(slug)) return "form";
  return RESERVED_FORM_SLUGS.has(slug) ? `${slug}-form` : slug;
}

/** `base`, or `base-2`, `base-3`… when the project already has it (the dialog's preview too). */
export function freeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const slug = `${base}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}

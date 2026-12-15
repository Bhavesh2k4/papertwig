import { z } from "zod";
import { NAME_MAX, RESERVED_SLUGS, SLUG_MAX, SLUG_MIN, SLUG_PATTERN } from "./project-rules.ts";

// A project's slug is its public address, `<slug>.papertwig.link`, and is unique across
// all workspaces. It is set when the project is created and never changes (owner,
// Phase 2 slice 2), so links people have shared keep working.

export const PROJECT_ERRORS = {
  slugTaken: "That address is taken. Choose another.",
  notFound: "That project no longer exists.",
} as const;

// Shown when a create is refused by the plan's project limit. No upgrade offer until
// billing exists (Phase 6).
export function projectLimitMessage(planName: string, limit: number): string {
  const projects = limit === 1 ? "1 project" : `${limit} projects`;
  return `The ${planName} plan includes ${projects}. Delete one to create another.`;
}

export const ProjectName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer.`);

export const ProjectSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(SLUG_MIN, `Use at least ${SLUG_MIN} characters.`)
  .max(SLUG_MAX, `Use ${SLUG_MAX} characters or fewer.`)
  .regex(SLUG_PATTERN, "Use letters, numbers and single hyphens, not at the start or end.")
  .refine((slug) => !RESERVED_SLUGS.has(slug), "That address is reserved. Choose another.");

export const ProjectId = z.uuid("That project no longer exists.");

export const CreateProjectInput = z.object({ name: ProjectName, slug: ProjectSlug });
export const RenameProjectInput = z.object({ id: ProjectId, name: ProjectName });
export const DeleteProjectInput = z.object({ id: ProjectId });
/** One person's star on a project (the sidebar keeps starred projects at the top). */
export const StarProjectInput = z.object({ id: ProjectId, starred: z.boolean() });

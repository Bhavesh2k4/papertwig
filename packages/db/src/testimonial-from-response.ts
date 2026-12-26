import { can, type FormDefinition, isLocked } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import {
  type ResponseField,
  type ResponsePicks,
  responseFields,
  testimonialFromPicks,
} from "@papertwig/core/testimonial-from-response";
import { and, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { isProjectGone, testimonialsUsed } from "./public-testimonial.ts";
import { form, formVersion } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submission } from "./schema/submission.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { workspacePlan } from "./workspace.ts";

// Tenant repository for a Pitcher Forms response made into a testimonial (Phase 8 slice
// 5b). Every function takes the workspace id first; the testimonial goes into the form's
// own project, found from the form row, never from the request. The response's id is the
// testimonial's submit_key, so one response makes one testimonial.

export type ResponseTestimonial = {
  /** The form's project, for the link to its testimonials. */
  projectSlug: string;
  /** This response is a testimonial already. */
  made: boolean;
};

/** The form's project and whether this response is a testimonial already; null: no form. */
export async function responseTestimonial(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  responseId: string,
): Promise<ResponseTestimonial | null> {
  const [row] = await db
    .select({ projectId: project.id, projectSlug: project.slug })
    .from(form)
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId)));
  if (!row) return null;
  const [made] = await db
    .select({ id: testimonial.id })
    .from(testimonial)
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        eq(testimonial.projectId, row.projectId),
        eq(testimonial.submitKey, responseId),
      ),
    );
  return { projectSlug: row.projectSlug, made: made !== undefined };
}

export type FromResponseResult =
  | { ok: true; testimonialId: string; projectSlug: string }
  | {
      ok: false;
      error: "not_found" | "spam" | "no_consent" | "already" | "locked" | "invalid";
      message?: string;
    }
  | { ok: false; error: "full"; limit: number };

/**
 * Makes the response a waiting testimonial in its form's project, from the owner's picks.
 * Refused: not the workspace's or not accepted (spam; hidden ones are not found), no ticked
 * permission in the version answered, a pick that is not one of its answers or too long,
 * a locked project, the plan's testimonials used up, or made already.
 */
export async function testimonialFromResponse(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  responseId: string,
  picks: Pick<ResponsePicks, ResponseField>,
): Promise<FromResponseResult> {
  try {
    return await db.transaction(async (tx): Promise<FromResponseResult> => {
      const found = await findResponse(tx, workspaceId, formId, responseId);
      if (!found || found.status === "over_quota") return { ok: false, error: "not_found" };
      if (found.status !== "accepted") return { ok: false, error: "spam" };
      const answers = found.answers as Record<string, unknown>;
      const schema = found.schema as FormDefinition;
      if (!responseFields(schema, answers).consented) return { ok: false, error: "no_consent" };
      const made = testimonialFromPicks(schema, answers, picks);
      if (!made.ok) return { ok: false, error: "invalid", message: made.message };
      const plan = await workspacePlan(tx, workspaceId);
      if (isLocked(found.older, PLANS[plan].limits.projects)) return { ok: false, error: "locked" };
      // Under the account's lock, so a repeat sent at once waits and then finds the first.
      const used = await testimonialsUsed(tx, workspaceId);
      const [repeat] = await tx
        .select({ id: testimonial.id })
        .from(testimonial)
        .where(
          and(eq(testimonial.projectId, found.projectId), eq(testimonial.submitKey, responseId)),
        );
      if (repeat) return { ok: false, error: "already" };
      const decision = can(plan, "testimonial.create", used);
      if (!decision.ok) return { ok: false, error: "full", limit: decision.limit };
      const id = uuidv7();
      const { content } = made;
      await tx.insert(testimonial).values({
        id,
        workspaceId,
        projectId: found.projectId,
        rating: content.rating,
        text: content.text,
        authorName: content.name,
        authorRole: content.role === "" ? null : content.role,
        source: "response",
        authorEmail: found.provedEmail,
        // The person gave it when they sent the response.
        consentAt: found.createdAt,
        submitKey: responseId,
      });
      return { ok: true, testimonialId: id, projectSlug: found.projectSlug };
    });
  } catch (err) {
    if (isProjectGone(err)) return { ok: false, error: "not_found" };
    throw err;
  }
}

/** The response, the version it answered and its form's project, all in the workspace. */
async function findResponse(tx: Tx, workspaceId: WorkspaceId, formId: string, id: string) {
  const [row] = await tx
    .select({
      createdAt: submission.createdAt,
      status: submission.status,
      answers: submission.answers,
      provedEmail: submission.provedEmail,
      schema: formVersion.schema,
      projectId: project.id,
      projectSlug: project.slug,
      older: olderProjects,
    })
    .from(submission)
    .innerJoin(
      form,
      and(eq(form.workspaceId, submission.workspaceId), eq(form.id, submission.formId)),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, submission.workspaceId),
        eq(formVersion.formId, submission.formId),
        eq(formVersion.id, submission.versionId),
      ),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        eq(submission.id, id),
      ),
    );
  return row ?? null;
}

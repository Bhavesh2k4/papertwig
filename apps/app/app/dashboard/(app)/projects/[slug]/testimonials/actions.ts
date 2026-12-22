"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import {
  DECISION_ERRORS,
  decisionMessage,
  TestimonialsDecision,
} from "@papertwig/core/testimonial";
import {
  AddTestimonialTag,
  addTagMessage,
  TestimonialTagsEdit,
} from "@papertwig/core/testimonial-organise";
import { setTestimonialsOpen } from "@papertwig/db/testimonial";
import {
  addTestimonialTag,
  deleteTestimonials,
  setTestimonialStatus,
  setTestimonialTags,
} from "@papertwig/db/testimonial-decide";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// A project's testimonials (Dandelion Testimonials, Phase 8 slices 1, 3 and 4). Each
// action authorises itself through the session's workspace (withWorkspace); a project of
// another workspace is "not found". Open to members as well as the owner, as the feedback
// board's switches are: collecting, approving and tagging testimonials is everyday work.
// Deleting is the owner's (core canManageWorkspace), as for responses.

const Input = z.object({ projectId: z.uuid(), open: z.enum(["on", "off"]) });
const NOT_FOUND = "That project no longer exists. Reload the page.";
const idsOf = (formData: FormData) => formData.getAll("ids").filter((v) => typeof v === "string");
const firstMessage = (error: z.ZodError) => error.issues[0]?.message ?? DECISION_ERRORS.invalid;

/** Switches the project's collection form on or off. */
export async function setCollectionAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = Input.safeParse({
    projectId: formData.get("projectId"),
    open: formData.get("open"),
  });
  if (!input.success) return { status: "error", message: NOT_FOUND };
  const result = await withWorkspace(({ db, workspace }) =>
    setTestimonialsOpen(workspace.id, db, input.data.projectId, input.data.open === "on"),
  );
  if (!result.ok) return { status: "error", message: NOT_FOUND };
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

/**
 * The approval queue: approve, reject or delete one testimonial or those selected. Ids of
 * another project or workspace change nothing; the message says how many did change.
 */
export async function decideTestimonialsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = TestimonialsDecision.safeParse({
    projectId: formData.get("projectId"),
    action: formData.get("action"),
    ids: idsOf(formData),
  });
  if (!input.success) return { status: "error", message: firstMessage(input.error) };
  const { projectId, action, ids } = input.data;
  const result = await withWorkspace(async ({ db, workspace }): Promise<FormState> => {
    if (action === "delete") {
      if (!canManageWorkspace(workspace.role)) {
        return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
      }
      const { deleted, jobId } = await deleteTestimonials(
        workspace.id,
        db,
        await outboxKey(),
        projectId,
        ids,
      );
      if (deleted === 0) return { status: "error", message: DECISION_ERRORS.notFound };
      await enqueue(jobId);
      log.info("testimonials.deleted", { projectId, count: deleted });
      return { status: "done", message: decisionMessage(action, deleted) };
    }
    const status = action === "approve" ? "approved" : "rejected";
    const n = await setTestimonialStatus(workspace.id, db, projectId, ids, status);
    if (n === 0) return { status: "error", message: DECISION_ERRORS.notFound };
    return { status: "done", message: decisionMessage(action, n) };
  });
  if (result.status === "done") revalidatePath("/dashboard", "layout");
  return result;
}

/** One testimonial's tags, typed with commas between; an empty box removes them. */
export async function tagTestimonialAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = TestimonialTagsEdit.safeParse({
    projectId: formData.get("projectId"),
    id: formData.get("id"),
    tags: formData.get("tags") ?? "",
  });
  if (!input.success) return { status: "error", message: firstMessage(input.error) };
  const { projectId, id, tags } = input.data;
  const saved = await withWorkspace(({ db, workspace }) =>
    setTestimonialTags(workspace.id, db, projectId, id, tags),
  );
  if (!saved) return { status: "error", message: DECISION_ERRORS.notFound };
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

/** Adds one tag to the testimonials selected; the message says how many took it. */
export async function addTagAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = AddTestimonialTag.safeParse({
    projectId: formData.get("projectId"),
    tag: formData.get("tag") ?? "",
    ids: idsOf(formData),
  });
  if (!input.success) return { status: "error", message: firstMessage(input.error) };
  const { projectId, tag, ids: chosen } = input.data;
  const result = await withWorkspace(({ db, workspace }) =>
    addTestimonialTag(workspace.id, db, projectId, chosen, tag),
  );
  if (result.found === 0) return { status: "error", message: DECISION_ERRORS.notFound };
  if (result.tagged > 0) revalidatePath("/dashboard", "layout");
  const message = addTagMessage(tag, result.tagged, result.full);
  // None took it only because each has TAGS_MAX already: that is the one failure.
  const failed = result.tagged === 0 && result.full > 0;
  return failed ? { status: "error", message } : { status: "done", message };
}

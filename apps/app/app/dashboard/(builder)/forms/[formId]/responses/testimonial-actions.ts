"use server";

import { ADD_TESTIMONIAL_ERRORS, testimonialsFullMessage } from "@papertwig/core/testimonial";
import { FROM_RESPONSE_ERRORS, ResponsePicks } from "@papertwig/core/testimonial-from-response";
import { testimonialFromResponse } from "@papertwig/db/testimonial-from-response";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// A response made into a testimonial (Phase 8 slice 5b). Authorised here: withWorkspace
// gives the caller's workspace, and a form or response of another reads as not found.
// Open to members, as adding testimonials is (slice 2). The permission and the picks are
// checked again in the database's transaction, against the version the visitor answered.

const value = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : undefined;
};

const MESSAGES = {
  not_found: FROM_RESPONSE_ERRORS.notFound,
  spam: FROM_RESPONSE_ERRORS.spam,
  no_consent: FROM_RESPONSE_ERRORS.noConsent,
  already: FROM_RESPONSE_ERRORS.already,
  locked: ADD_TESTIMONIAL_ERRORS.locked,
} as const;

export async function makeTestimonialAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const input = ResponsePicks.safeParse({
    formId: value(formData, "formId"),
    responseId: value(formData, "responseId"),
    text: formData.getAll("text"),
    name: value(formData, "name"),
    role: value(formData, "role"),
    rating: value(formData, "rating"),
  });
  if (!input.success) return { status: "error", message: FROM_RESPONSE_ERRORS.choose };
  const { formId, responseId, ...picks } = input.data;
  const result = await withWorkspace(({ db, workspace }) =>
    testimonialFromResponse(workspace.id, db, formId, responseId, picks),
  );
  if (!result.ok) {
    if (result.error === "full") {
      return { status: "error", message: testimonialsFullMessage(result.limit, 0) };
    }
    if (result.error === "invalid") {
      return { status: "error", message: result.message ?? FROM_RESPONSE_ERRORS.stale };
    }
    return { status: "error", message: MESSAGES[result.error] };
  }
  log.info("testimonials.from_response", { formId });
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

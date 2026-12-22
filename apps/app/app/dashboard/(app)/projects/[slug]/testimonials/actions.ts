"use server";

import { setTestimonialsOpen } from "@papertwig/db/testimonial";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// A project's testimonials (Dandelion Testimonials, Phase 8 slice 1). Each action
// authorises itself through the session's workspace (withWorkspace); a project of another
// workspace is "not found". Open to members as well as the owner, as the feedback board's
// switches are: collecting testimonials is everyday work.

const Input = z.object({ projectId: z.uuid(), open: z.enum(["on", "off"]) });
const NOT_FOUND = "That project no longer exists. Reload the page.";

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

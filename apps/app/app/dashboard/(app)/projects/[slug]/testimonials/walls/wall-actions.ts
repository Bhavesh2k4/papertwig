"use server";

import { WALL_ERRORS, WallInput, wallProblems } from "@papertwig/core/testimonial-wall";
import {
  createWall,
  deleteWall,
  updateWall,
  type WallChange,
} from "@papertwig/db/testimonial-wall";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { WallFormState } from "./wall-state.ts";

// Testimonial walls (Phase 8 slice 7): create, save and delete. Each action authorises
// itself through the session's workspace (withWorkspace); another workspace's project or
// wall is "not found". Open to members, as approving is. Each change rebuilds the wall's
// public copy (its jobs are enqueued here); a new address or a delete removes the old one.

const Ids = z.object({
  projectId: z.uuid(),
  /** Only for the address to go on to; the project itself is found by its id. */
  projectSlug: z.string().regex(/^[a-z0-9-]{1,64}$/),
});
const WallId = z.uuid();

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function idsOf(formData: FormData) {
  const ids = Ids.safeParse({
    projectId: field(formData, "projectId"),
    projectSlug: field(formData, "projectSlug"),
  });
  return ids.success ? ids.data : null;
}

const wallsHref = (projectSlug: string) => `/dashboard/projects/${projectSlug}/testimonials/walls`;

function refused(result: Exclude<WallChange, { ok: true }>): WallFormState {
  if (result.error === "slug_taken") {
    return { status: "error", fields: { slug: WALL_ERRORS.slugTaken } };
  }
  return {
    status: "error",
    message: result.error === "full" ? WALL_ERRORS.full : WALL_ERRORS.notFound,
  };
}

async function enqueueAll(jobIds: readonly string[]): Promise<void> {
  for (const id of jobIds) await enqueue(id);
}

/** Saves the wall (a new one when there is no wallId, which then goes on to its own page). */
export async function saveWallAction(
  _prev: WallFormState,
  formData: FormData,
): Promise<WallFormState> {
  const ids = idsOf(formData);
  if (!ids) return { status: "error", message: WALL_ERRORS.notFound };
  const rawId = field(formData, "wallId");
  const wallId = rawId ? WallId.safeParse(rawId) : null;
  if (wallId && !wallId.success) return { status: "error", message: WALL_ERRORS.notFound };
  const input = WallInput.safeParse({
    name: field(formData, "name"),
    slug: field(formData, "slug"),
    layout: field(formData, "layout"),
    pick: field(formData, "pick"),
    tags: field(formData, "tags"),
    minRating: field(formData, "minRating"),
    picked: formData.getAll("picked"),
    theme: field(formData, "theme"),
    sites: field(formData, "sites"),
  });
  if (!input.success) return { status: "error", fields: wallProblems(input.error.issues) };

  const outcome = await withWorkspace(async ({ db, workspace }) => {
    const key = await outboxKey();
    const saved = wallId
      ? await updateWall(workspace.id, db, key, ids.projectId, wallId.data, input.data)
      : await createWall(workspace.id, db, key, ids.projectId, input.data);
    if (saved.ok) await enqueueAll(saved.jobIds);
    return saved;
  });
  if (!outcome.ok) return refused(outcome);
  revalidatePath("/dashboard", "layout");
  if (wallId) return { status: "done" };
  // redirect() throws, so it stays outside withWorkspace's database scope.
  redirect(`${wallsHref(ids.projectSlug)}/${outcome.id}?saved=1`);
}

/** Deletes the wall and goes back to the list; its address stops showing it. */
export async function deleteWallAction(
  _prev: WallFormState,
  formData: FormData,
): Promise<WallFormState> {
  const ids = idsOf(formData);
  const wallId = WallId.safeParse(field(formData, "wallId"));
  if (!ids || !wallId.success) return { status: "error", message: WALL_ERRORS.notFound };
  const outcome = await withWorkspace(async ({ db, workspace }) => {
    const gone = await deleteWall(workspace.id, db, await outboxKey(), ids.projectId, wallId.data);
    if (gone.ok) await enqueueAll(gone.jobIds);
    return gone;
  });
  if (!outcome.ok) return refused(outcome);
  revalidatePath("/dashboard", "layout");
  redirect(`${wallsHref(ids.projectSlug)}?deleted=1`);
}

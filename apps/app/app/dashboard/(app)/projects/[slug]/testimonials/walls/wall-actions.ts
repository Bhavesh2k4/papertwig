"use server";

import { NAME_MAX } from "@papertwig/core";
import { newWall, WALL_ERRORS, WallSettings, WallSlug } from "@papertwig/core/testimonial-wall";
import {
  createWall,
  deleteWall,
  listWalls,
  updateWall,
  type WallChange,
} from "@papertwig/db/testimonial-wall";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../../form-state.ts";

// Testimonial walls: make, save, move and delete. Each action authorises itself through the
// session's workspace (withWorkspace); another workspace's project or wall is "not found".
// Open to members, as approving is. Each change rebuilds the wall's public copy (its jobs are
// enqueued here); a new address or a delete removes the old one.

const ProjectId = z.uuid();
/** Only for the address to go on to; the project itself is found by its id. */
const ProjectSlug = z.string().regex(/^[a-z0-9-]{1,64}$/);
const Name = z.string().trim().min(1, WALL_ERRORS.name).max(NAME_MAX, WALL_ERRORS.nameLong);
const Ids = z.object({ projectId: ProjectId, wallId: z.uuid() });
const Create = z.object({ projectId: ProjectId, projectSlug: ProjectSlug, name: Name });
const Save = Ids.extend({ wall: WallSettings });
const Move = Ids.extend({ slug: WallSlug });
const Delete = Ids.extend({ projectSlug: ProjectSlug });

const wallsHref = (projectSlug: string) => `/dashboard/projects/${projectSlug}/testimonials/walls`;

const REFUSED = {
  slug_taken: WALL_ERRORS.slugTaken,
  full: WALL_ERRORS.full,
  not_found: WALL_ERRORS.notFound,
} as const;

const failed = (message: string): FormState => ({ status: "error", message });

/** The first problem with a field a person can fix; else the wall or project is gone. */
function invalid(error: z.ZodError, field: string): FormState {
  return failed(error.issues.find((i) => i.path[0] === field)?.message ?? WALL_ERRORS.notFound);
}

/** After a change: its jobs are enqueued and the dashboard reads it again. */
async function changed(outcome: WallChange): Promise<FormState> {
  if (!outcome.ok) return failed(REFUSED[outcome.error]);
  for (const id of outcome.jobIds) await enqueue(id);
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

/** Makes a wall of every approved testimonial and goes on to its page. */
export async function createWallAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = Create.safeParse(Object.fromEntries(formData));
  if (!input.success) return invalid(input.error, "name");
  const { projectId, projectSlug, name } = input.data;
  const outcome = await withWorkspace(async ({ db, workspace }) => {
    const taken = (await listWalls(workspace.id, db, projectId)).map((w) => w.slug);
    return createWall(workspace.id, db, await outboxKey(), projectId, newWall(name, taken));
  });
  const state = await changed(outcome);
  if (!outcome.ok) return state;
  // redirect() throws, so it stays outside withWorkspace's database scope.
  redirect(`${wallsHref(projectSlug)}/${outcome.id}`);
}

/** Saves the wall's settings as they are edited; its address is moveWallAction's. */
export async function saveWallAction(input: unknown): Promise<FormState> {
  const parsed = Save.safeParse(input);
  if (!parsed.success) return invalid(parsed.error, "wall");
  const { projectId, wallId, wall } = parsed.data;
  return changed(
    await withWorkspace(async ({ db, workspace }) =>
      updateWall(workspace.id, db, await outboxKey(), projectId, wallId, wall),
    ),
  );
}

/** Gives the wall another address; the old one stops working. */
export async function moveWallAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = Move.safeParse(Object.fromEntries(formData));
  if (!input.success) return invalid(input.error, "slug");
  const { projectId, wallId, slug } = input.data;
  return changed(
    await withWorkspace(async ({ db, workspace }) =>
      updateWall(workspace.id, db, await outboxKey(), projectId, wallId, { slug }),
    ),
  );
}

/** Deletes the wall and goes back to the list; its address stops showing it. */
export async function deleteWallAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const input = Delete.safeParse(Object.fromEntries(formData));
  if (!input.success) return failed(WALL_ERRORS.notFound);
  const { projectId, projectSlug, wallId } = input.data;
  const outcome = await withWorkspace(async ({ db, workspace }) =>
    deleteWall(workspace.id, db, await outboxKey(), projectId, wallId),
  );
  const state = await changed(outcome);
  if (!outcome.ok) return state;
  redirect(`${wallsHref(projectSlug)}?deleted=1`);
}

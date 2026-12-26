"use server";

import { POST_BODY_MAX, PostId, PostInput } from "@papertwig/core/changelog";
import { SEARCH_MAX } from "@papertwig/core/inbox";
import { renderMarkdown } from "@papertwig/core/markdown";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import {
  createPost,
  deletePost,
  type Notify,
  type PostChange,
  setPostPublished,
  updatePost,
} from "@papertwig/db/changelog";
import { findIdeasToShip } from "@papertwig/db/changelog-dashboard";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueue, getSession, outboxKey, pagesSite, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// The changelog's editor (Phase 7 slice 6): save a draft, publish, take back to a draft,
// delete, preview, and find ideas for it. Each action authorises itself through the session's workspace
// (withWorkspace); another workspace's project or post is "not found". Open to members
// (owner, 2026-12-22): writing up what shipped is everyday work. A change to a published
// post rebuilds the public changelog at once. Slice 7: the post's shipped ideas come with
// it, and on a paid plan publishing queues the emails to their voters (`notify`).

const ProjectId = z.uuid();
/** Only for the address to go on to; the project itself is found by its id. */
const ProjectSlug = z.string().regex(/^[a-z0-9-]{1,64}$/);
const IdeaSearch = z.string().max(SEARCH_MAX).trim();
const PreviewBody = z.string().max(POST_BODY_MAX * 2);

const NOT_FOUND = "That post or board no longer exists. Reload the page.";
const SLUG_TAKEN = "Another post has this address. Choose another.";

type Refused = Exclude<PostChange, { ok: true }>;

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function refused(result: Refused): FormState {
  return result.error === "slug_taken"
    ? { status: "error", fields: { slug: SLUG_TAKEN } }
    : { status: "error", message: NOT_FOUND };
}

async function sent(jobIds: string[]): Promise<void> {
  for (const id of jobIds) await enqueue(id);
  revalidatePath("/dashboard", "layout");
}

function ids(formData: FormData) {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const slug = ProjectSlug.safeParse(field(formData, "projectSlug"));
  return project.success && slug.success ? { projectId: project.data, slug: slug.data } : null;
}

function input(formData: FormData) {
  const parsed = PostInput.safeParse({
    title: field(formData, "title"),
    body: field(formData, "body"),
    slug: field(formData, "slug"),
    tags: formData.getAll("tags"),
    ideaIds: formData.getAll("ideaIds"),
  });
  if (parsed.success) return { ok: true as const, data: parsed.data };
  const fields: NonNullable<FormState["fields"]> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (
      key === "title" ||
      key === "body" ||
      key === "slug" ||
      key === "tags" ||
      key === "ideaIds"
    ) {
      fields[key] ??= issue.message;
    }
  }
  return { ok: false as const, state: { status: "error", fields } satisfies FormState };
}

/** The voters' emails go only on a plan with them (core plans.ts). */
function notifyFor(plan: PlanKey): Notify {
  return hasFeature(plan, "shippedEmails") ? { pages: pagesSite() } : null;
}

/**
 * Saves the post (a new one when there is no postId), and publishes it when the button
 * sent `intent=publish`. A new post goes on to its own page.
 */
export async function savePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const found = ids(formData);
  if (!found) return { status: "error", message: NOT_FOUND };
  const rawId = field(formData, "postId");
  const postId = rawId ? PostId.safeParse(rawId) : null;
  if (postId && !postId.success) return { status: "error", message: NOT_FOUND };
  const typed = input(formData);
  if (!typed.ok) return typed.state;
  const publish = field(formData, "intent") === "publish";

  const outcome = await withWorkspace(
    async ({ db, workspace }): Promise<FormState | { created: string }> => {
      const key = await outboxKey();
      const notify = notifyFor(workspace.plan);
      const saved = postId
        ? await updatePost(workspace.id, db, key, found.projectId, postId.data, typed.data, notify)
        : await createPost(workspace.id, db, found.projectId, typed.data);
      if (!saved.ok) return refused(saved);
      const jobIds = [...saved.jobIds];
      if (publish) {
        const shown = await setPostPublished(
          workspace.id,
          db,
          key,
          found.projectId,
          saved.id,
          true,
          notify,
        );
        if (!shown.ok) return refused(shown);
        jobIds.push(...shown.jobIds);
      }
      await sent(jobIds);
      return postId ? { status: "done" } : { created: saved.id };
    },
  );
  if (!("created" in outcome)) return outcome;
  // redirect() throws, so it stays outside withWorkspace's database scope.
  redirect(`/dashboard/projects/${found.slug}/feedback/changelog/${outcome.created}?saved=1`);
}

/** Takes a published post back to a draft: it leaves the changelog at the rebuild. */
export async function unpublishPostAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const found = ids(formData);
  const postId = PostId.safeParse(field(formData, "postId"));
  if (!found || !postId.success) return { status: "error", message: NOT_FOUND };
  return withWorkspace(async ({ db, workspace }) => {
    const key = await outboxKey();
    const result = await setPostPublished(
      workspace.id,
      db,
      key,
      found.projectId,
      postId.data,
      false,
    );
    if (!result.ok) return refused(result);
    await sent(result.jobIds);
    return { status: "done" };
  });
}

/** Deletes the post for good, then goes back to the list. */
export async function deletePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const found = ids(formData);
  const postId = PostId.safeParse(field(formData, "postId"));
  if (!found || !postId.success) return { status: "error", message: NOT_FOUND };
  const result = await withWorkspace(async ({ db, workspace }) => {
    const deleted = await deletePost(
      workspace.id,
      db,
      await outboxKey(),
      found.projectId,
      postId.data,
    );
    if (deleted.ok) await sent(deleted.jobIds);
    return deleted;
  });
  if (!result.ok) return refused(result);
  redirect(`/dashboard/projects/${found.slug}/feedback?tab=changelog`);
}

/**
 * Preview: the body as the changelog will show it, rendered by the same code as
 * the copy (core renderMarkdown, allow-listed). Reads and writes nothing, so it only needs
 * someone signed in.
 */
export async function previewPostAction(body: string): Promise<{ html: string } | null> {
  const text = PreviewBody.safeParse(body);
  if (!text.success || !(await getSession())) return null;
  return { html: renderMarkdown(text.data) };
}

/** "Add idea" on the writing page: the board's ideas whose title has `q`, the likely ones first. */
export async function findIdeasAction(projectId: string, q: string) {
  const project = ProjectId.safeParse(projectId);
  const text = IdeaSearch.safeParse(q);
  if (!project.success || !text.success) return null;
  return withWorkspace(({ db, workspace }) =>
    findIdeasToShip(workspace.id, db, project.data, text.data),
  );
}

"use server";

import { CustomerIdea, CustomerVote, IdeaId, IdeaReply } from "@papertwig/core/feedback";
import {
  addCustomerIdea,
  addCustomerVote,
  type IdeaChange,
  mergeIdea,
  setIdeaReply,
} from "@papertwig/db/idea-owner";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// The owner's tools on an idea (Phase 7 slice 3): the official reply, merging a duplicate,
// and an idea or a vote added for a customer. Each action authorises itself through the
// session's workspace (withWorkspace); another workspace's project or idea is "not found".
// Open to members, like approving ideas (owner, 2026-12-18). Each change rebuilds the
// public board at once.

const ProjectId = z.uuid();

const MESSAGES: Record<Exclude<IdeaChange, { ok: true }>["error"], string> = {
  not_found: "That idea no longer exists or was merged. Reload the page.",
  merge_target: "Choose another idea that is on the board.",
  already_voted: "That person's vote already counts for this idea.",
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

/** The first problem with each field Zod found. */
function problems(issues: readonly z.core.$ZodIssue[]): FormState["fields"] {
  const fields: NonNullable<FormState["fields"]> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in fields)) {
      (fields as Record<string, string>)[key] = issue.message;
    }
  }
  return fields;
}

async function done(
  result: { ok: true; jobIds: string[] } | Exclude<IdeaChange, { ok: true }>,
  values?: FormState["values"],
): Promise<FormState> {
  if (!result.ok) return { status: "error", message: MESSAGES[result.error], values };
  for (const id of result.jobIds) await enqueue(id);
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

/** Saves the idea's official reply; an empty one removes it. */
export async function setReplyAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const typed = field(formData, "reply");
  const values = { reply: typed };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const idea = IdeaId.safeParse(field(formData, "ideaId"));
  if (!project.success || !idea.success) {
    return { status: "error", message: MESSAGES.not_found, values };
  }
  const reply = IdeaReply.safeParse(typed);
  if (!reply.success) {
    return { status: "error", fields: { reply: reply.error.issues[0]?.message }, values };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await setIdeaReply(workspace.id, db, await outboxKey(), project.data, idea.data, reply.data),
      values,
    ),
  );
}

/** Merges the idea into another on the board, for good. */
export async function mergeIdeaAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const source = IdeaId.safeParse(field(formData, "ideaId"));
  if (!project.success || !source.success) {
    return { status: "error", message: MESSAGES.not_found };
  }
  const target = IdeaId.safeParse(field(formData, "targetId"));
  if (!target.success) return { status: "error", message: MESSAGES.merge_target };
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await mergeIdea(workspace.id, db, await outboxKey(), project.data, source.data, target.data),
    ),
  );
}

/** A vote for a customer, by their address: it counts at once and sends them nothing. */
export async function addCustomerVoteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { email: field(formData, "email"), name: field(formData, "name") };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const idea = IdeaId.safeParse(field(formData, "ideaId"));
  if (!project.success || !idea.success) {
    return { status: "error", message: MESSAGES.not_found, values };
  }
  const input = CustomerVote.safeParse(values);
  if (!input.success) {
    return { status: "error", fields: problems(input.error.issues), values };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await addCustomerVote(
        workspace.id,
        db,
        await outboxKey(),
        project.data,
        idea.data,
        input.data,
      ),
      values,
    ),
  );
}

/** An idea for a customer: straight onto the board, with their vote counted. */
export async function addCustomerIdeaAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = {
    title: field(formData, "title"),
    details: field(formData, "details"),
    categoryId: field(formData, "categoryId"),
    email: field(formData, "email"),
    name: field(formData, "name"),
  };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found, values };
  const input = CustomerIdea.safeParse({ ...values, categoryId: values.categoryId || null });
  if (!input.success) {
    return { status: "error", fields: problems(input.error.issues), values };
  }
  return withWorkspace(async ({ db, workspace }) => {
    const added = await addCustomerIdea(
      workspace.id,
      db,
      await outboxKey(),
      project.data,
      input.data,
    );
    if (!added.ok) return { status: "error", message: MESSAGES.not_found, values };
    return done(added);
  });
}

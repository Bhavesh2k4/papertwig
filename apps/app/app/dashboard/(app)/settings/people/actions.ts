"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import { INVITE_ERRORS, InviteInput, inviteLink, seatsMessage } from "@papertwig/core/invite";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { cancelInvite, createInvite, type InviteFailure, resendInvite } from "@papertwig/db/invite";
import { leaveWorkspace, removeMember } from "@papertwig/db/members";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  appOrigin,
  enqueue,
  outboxKey,
  type WorkspaceContext,
  withWorkspace,
} from "@/lib/server.ts";
import type { FormState } from "../../../form-state.ts";
import { PROJECTS_HREF } from "../../../nav";

// Settings › People (Phase 6b slice 3a). The workspace and the caller come from the
// session; the form sends only the membership to remove. Only the owner removes; only a
// member leaves (the owner deletes the workspace instead).

const MembershipId = z.string().min(1).max(64);
const InvitationId = z.string().min(1).max(64);

const refresh = () => revalidatePath("/dashboard", "layout");

function failure(f: InviteFailure): string {
  switch (f.error) {
    case "seats":
      return seatsMessage(f.limit, f.used);
    case "resend_soon":
      return INVITE_ERRORS.resendSoon;
    case "not_found":
      return INVITE_ERRORS.notFound;
    default:
      return INVITE_ERRORS[f.error];
  }
}

// A new link for each send: the token goes only into the sealed email; its hash is stored.
async function newLink(ctx: WorkspaceContext) {
  const token = newVerifyToken();
  return {
    tokenHash: await hashVerifyToken(token),
    url: inviteLink(appOrigin(), token),
    inviter: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name },
    workspaceName: ctx.workspace.name,
    now: new Date(),
  };
}

/** The owner invites an address (Phase 6b slice 3b). */
export async function inviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const typed = formData.get("email");
  const values = { name: typeof typed === "string" ? typed : "" };
  const parsed = InviteInput.safeParse({ email: values.name });
  if (!parsed.success) {
    const fields = z.flattenError(parsed.error).fieldErrors;
    return { status: "error", fields: { name: fields.email?.[0] }, values };
  }
  return withWorkspace(async (ctx) => {
    if (!canManageWorkspace(ctx.workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed, values };
    }
    const sent = await createInvite(
      ctx.workspace.id,
      ctx.db,
      await outboxKey(),
      parsed.data.email,
      await newLink(ctx),
    );
    if (!sent.ok) return { status: "error", message: failure(sent), values };
    await enqueue(sent.jobId);
    log.info("workspace.invited", { workspaceId: ctx.workspace.id });
    refresh();
    return { status: "done" };
  });
}

/** Sends a waiting invite again, with a new link. */
export async function resendInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = InvitationId.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: INVITE_ERRORS.notFound };
  return withWorkspace(async (ctx) => {
    if (!canManageWorkspace(ctx.workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    const sent = await resendInvite(
      ctx.workspace.id,
      ctx.db,
      await outboxKey(),
      id.data,
      await newLink(ctx),
    );
    if (!sent.ok) return { status: "error", message: failure(sent) };
    await enqueue(sent.jobId);
    refresh();
    return { status: "done" };
  });
}

/** Cancels a waiting invite: the link stops and the seat frees. */
export async function cancelInviteAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = InvitationId.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: INVITE_ERRORS.notFound };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    if (!(await cancelInvite(workspace.id, db, id.data))) {
      return { status: "error", message: INVITE_ERRORS.notFound };
    }
    refresh();
    return { status: "done" };
  });
}

export async function removePersonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = MembershipId.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: WORKSPACE_ERRORS.memberGone };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    if (!(await removeMember(workspace.id, db, id.data))) {
      return { status: "error", message: WORKSPACE_ERRORS.memberGone };
    }
    log.info("workspace.member_removed", { workspaceId: workspace.id });
    refresh();
    return { status: "done" };
  });
}

export async function leaveWorkspaceAction(_prev: FormState): Promise<FormState> {
  const left = await withWorkspace(async ({ db, workspace, userId }) => {
    const ok = await leaveWorkspace(workspace.id, db, userId);
    if (ok) log.info("workspace.member_left", { workspaceId: workspace.id });
    return ok;
  });
  // An owner has no member row to drop.
  if (!left) return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
  refresh();
  // The next workspace they belong to opens, or a new empty one of their own.
  redirect(PROJECTS_HREF);
}

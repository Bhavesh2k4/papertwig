"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import { parseHostname } from "@papertwig/core/custom-domain";
import {
  addDomain,
  type DomainError,
  reconnectDomain,
  removeDomain,
  requestDomainCheck,
} from "@papertwig/db/custom-domain";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../form-state.ts";

// A project's custom domain (Phase 6 slice 6). Each action authorises itself through the
// session's workspace (withWorkspace); a project of another workspace is "not found". The
// checks run in the jobs Worker: these only write rows and queue jobs. Owner only (core
// canManageWorkspace).

const ProjectId = z.uuid();

const MESSAGES: Record<DomainError, string> = {
  not_found: "That project or domain no longer exists. Reload the page.",
  has_domain: "This project already has a custom domain. Remove it first.",
  taken: "Another Papertwig account already uses that domain.",
  limit: "Your plan’s custom domains are all in use.",
  locked: "This project is locked on your plan, so it can’t use a custom domain.",
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function refresh() {
  revalidatePath("/dashboard", "layout");
}

export async function addDomainAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const typed = field(formData, "hostname");
  const values = { name: typed };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found, values };
  const host = parseHostname(typed);
  if (!host.ok) return { status: "error", fields: { name: host.error }, values };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed, values };
    }
    const result = await addDomain(workspace.id, db, await outboxKey(), {
      projectId: project.data,
      hostname: host.hostname,
    });
    if (!result.ok) return { status: "error", message: MESSAGES[result.error], values };
    await enqueue(result.jobId);
    refresh();
    return { status: "done" };
  });
}

export async function removeDomainAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    const result = await removeDomain(workspace.id, db, await outboxKey(), project.data);
    if (!result.ok) return { status: "error", message: MESSAGES.not_found };
    for (const id of result.jobIds) await enqueue(id);
    refresh();
    return { status: "done" };
  });
}

export async function checkDomainAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    const result = await requestDomainCheck(
      workspace.id,
      db,
      await outboxKey(),
      project.data,
      new Date(),
    );
    if (!result.ok) {
      const message =
        result.error === "too_soon"
          ? "Checked a moment ago. Try again in half a minute."
          : MESSAGES.not_found;
      return { status: "error", message };
    }
    await enqueue(result.jobId);
    return { status: "done" };
  });
}

export async function reconnectDomainAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    const result = await reconnectDomain(workspace.id, db, await outboxKey(), project.data);
    if (!result.ok) return { status: "error", message: MESSAGES[result.error] };
    await enqueue(result.jobId);
    refresh();
    return { status: "done" };
  });
}

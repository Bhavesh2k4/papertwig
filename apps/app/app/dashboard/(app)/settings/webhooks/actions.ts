"use server";

import { canManageWorkspace, PLANS } from "@papertwig/core";
import {
  WebhookFormsInput,
  WebhookIdInput,
  WebhookUrlInput,
  webhookUrl,
} from "@papertwig/core/webhook";
import { WEBHOOK_ERRORS } from "@papertwig/core/webhook-rules";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  replayWebhookDelivery,
  rotateWebhookSecret,
  setWebhookActive,
} from "@papertwig/db/webhook";
import { setWebhookForms } from "@papertwig/db/webhook-forms";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { webhookKey, withWorkspace } from "@/lib/server.ts";
import type { WebhookState } from "./webhook-state.ts";

// Each action authorises itself: withWorkspace reads this request's session and returns
// the caller's workspace, role and plan; only the owner may change webhooks. Ids from the
// form are looked up inside that workspace only, so another workspace's read as gone.
// vinext refuses actions posted from another origin before they run.

const PAGE = "/dashboard/settings/webhooks";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const notAllowed: WebhookState = { status: "error", message: WEBHOOK_ERRORS.notAllowed };
const gone: WebhookState = { status: "error", message: WEBHOOK_ERRORS.notFound };

export async function createWebhookAction(
  _prev: WebhookState,
  formData: FormData,
): Promise<WebhookState> {
  const url = field(formData, "url");
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return { ...notAllowed, url };
    if (PLANS[workspace.plan].limits.webhooks === 0) {
      return { status: "error", message: WEBHOOK_ERRORS.plan, url };
    }
    const parsed = WebhookUrlInput.safeParse({ url });
    const checked = parsed.success ? webhookUrl(parsed.data.url) : null;
    if (!checked) return { status: "error", urlError: WEBHOOK_ERRORS.url, url };
    const result = await createWebhookEndpoint(
      workspace.id,
      db,
      await webhookKey(),
      workspace.plan,
      checked.href,
    );
    if (!result.ok) return { status: "error", message: WEBHOOK_ERRORS.limit, url };
    log.info("webhook.created", { workspaceId: workspace.id, endpointId: result.endpoint.id });
    revalidatePath(PAGE);
    return { status: "done", secret: result.secret };
  });
}

export async function rotateWebhookAction(
  _prev: WebhookState,
  formData: FormData,
): Promise<WebhookState> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return notAllowed;
    const parsed = WebhookIdInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return gone;
    const secret = await rotateWebhookSecret(workspace.id, db, await webhookKey(), parsed.data.id);
    if (!secret) return gone;
    log.info("webhook.rotated", { workspaceId: workspace.id, endpointId: parsed.data.id });
    return { status: "done", secret };
  });
}

export async function setWebhookActiveAction(
  _prev: WebhookState,
  formData: FormData,
): Promise<WebhookState> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return notAllowed;
    const parsed = WebhookIdInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return gone;
    const active = field(formData, "active") === "true";
    if (!(await setWebhookActive(workspace.id, db, parsed.data.id, active))) return gone;
    revalidatePath(PAGE);
    return { status: "done" };
  });
}

export async function deleteWebhookAction(
  _prev: WebhookState,
  formData: FormData,
): Promise<WebhookState> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return notAllowed;
    const parsed = WebhookIdInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return gone;
    if (!(await deleteWebhookEndpoint(workspace.id, db, parsed.data.id))) return gone;
    log.info("webhook.deleted", { workspaceId: workspace.id, endpointId: parsed.data.id });
    revalidatePath(PAGE);
    return { status: "done" };
  });
}

export async function replayDeliveryAction(
  _prev: WebhookState,
  formData: FormData,
): Promise<WebhookState> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return notAllowed;
    if (PLANS[workspace.plan].limits.webhooks === 0) {
      return { status: "error", message: WEBHOOK_ERRORS.plan };
    }
    const parsed = WebhookIdInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return gone;
    const result = await replayWebhookDelivery(workspace.id, db, parsed.data.id);
    if (result === "not_found") return gone;
    if (result === "not_finished") return { status: "error", message: WEBHOOK_ERRORS.replay };
    revalidatePath(PAGE);
    return { status: "done" };
  });
}

export type WebhookFormsResult = { ok: true } | { ok: false; message: string };

/**
 * What an endpoint receives: its events (Phase 7 slice 10, at least one) and, for form
 * responses, all forms or only those chosen (Phase 5b). Not limited by the plan, like
 * turning one off: the plan's endpoints are counted, not their events.
 */
export async function setWebhookFormsAction(input: unknown): Promise<WebhookFormsResult> {
  return withWorkspace(async ({ db, workspace }): Promise<WebhookFormsResult> => {
    if (!canManageWorkspace(workspace.role))
      return { ok: false, message: WEBHOOK_ERRORS.notAllowed };
    const parsed = WebhookFormsInput.safeParse(input);
    if (!parsed.success) {
      const events = parsed.error.issues.some((i) => i.path[0] === "events");
      return { ok: false, message: events ? WEBHOOK_ERRORS.noEvents : WEBHOOK_ERRORS.notFound };
    }
    const { id, events, allForms, formIds } = parsed.data;
    const found = await setWebhookForms(
      workspace.id,
      db,
      id,
      allForms ? { allForms, events } : { allForms, formIds, events },
    );
    if (!found) return { ok: false, message: WEBHOOK_ERRORS.notFound };
    revalidatePath(PAGE);
    return { ok: true };
  });
}

import type { WebhookEventName } from "@papertwig/core/webhook-rules";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { webhookEndpoint, webhookEndpointForm } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for which forms each webhook receives (Phase 5b): all of the
// workspace's forms (the default), or only those chosen; and which events (Phase 7 slice
// 10, set with the forms). Every statement is scoped by the
// workspace, so another workspace's endpoint or form reads as not found.

/** What an endpoint receives; `formIds` is empty when it receives all forms. */
export type WebhookForms = { endpointId: string; allForms: boolean; formIds: string[] };

/** Each endpoint's choice, oldest endpoint first. */
export async function listWebhookForms(workspaceId: WorkspaceId, db: Db): Promise<WebhookForms[]> {
  const endpoints = await db
    .select({ id: webhookEndpoint.id, allForms: webhookEndpoint.allForms })
    .from(webhookEndpoint)
    .where(eq(webhookEndpoint.workspaceId, workspaceId))
    .orderBy(asc(webhookEndpoint.createdAt), asc(webhookEndpoint.id));
  const rows = await db
    .select({ endpointId: webhookEndpointForm.endpointId, formId: webhookEndpointForm.formId })
    .from(webhookEndpointForm)
    .where(eq(webhookEndpointForm.workspaceId, workspaceId));
  return endpoints.map((e) => ({
    endpointId: e.id,
    allForms: e.allForms,
    formIds: e.allForms ? [] : rows.filter((r) => r.endpointId === e.id).map((r) => r.formId),
  }));
}

// Locks the endpoint's row so two changes at once apply one after the other.
async function lockEndpoint(
  tx: Tx,
  workspaceId: WorkspaceId,
  id: string,
): Promise<{ allForms: boolean } | undefined> {
  const [row] = await tx
    .select({ allForms: webhookEndpoint.allForms })
    .from(webhookEndpoint)
    .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)))
    .for("update");
  return row;
}

async function addForms(
  tx: Tx,
  workspaceId: WorkspaceId,
  endpointId: string,
  formIds: string[],
): Promise<void> {
  if (formIds.length === 0) return;
  await tx
    .insert(webhookEndpointForm)
    .values(formIds.map((formId) => ({ workspaceId, endpointId, formId })))
    .onConflictDoNothing();
}

/**
 * Sets an endpoint to all forms, or to only `formIds`; ids of forms not in the workspace
 * are left out. With `events` (at least one, checked by the caller), what it receives too.
 * False when the endpoint is not found.
 */
export async function setWebhookForms(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  choice: ({ allForms: true } | { allForms: false; formIds: string[] }) & {
    events?: WebhookEventName[];
  },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    if (!(await lockEndpoint(tx, workspaceId, id))) return false;
    await tx
      .update(webhookEndpoint)
      .set({ allForms: choice.allForms, ...(choice.events ? { events: choice.events } : {}) })
      .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)));
    await tx
      .delete(webhookEndpointForm)
      .where(
        and(
          eq(webhookEndpointForm.workspaceId, workspaceId),
          eq(webhookEndpointForm.endpointId, id),
        ),
      );
    if (choice.allForms || choice.formIds.length === 0) return true;
    const owned = await tx
      .select({ id: form.id })
      .from(form)
      .where(and(eq(form.workspaceId, workspaceId), inArray(form.id, choice.formIds)));
    await addForms(
      tx,
      workspaceId,
      id,
      owned.map((f) => f.id),
    );
    return true;
  });
}

/**
 * Includes one form in an endpoint, or leaves it out (the form's own settings). Leaving a
 * form out of an all-forms endpoint switches it to every other form the workspace has now.
 * False when the endpoint or the form is not found.
 */
export async function setWebhookForm(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  formId: string,
  on: boolean,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const endpoint = await lockEndpoint(tx, workspaceId, id);
    if (!endpoint) return false;
    const [found] = await tx
      .select({ id: form.id })
      .from(form)
      .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId)));
    if (!found) return false;
    if (endpoint.allForms) {
      if (on) return true;
      const others = await tx
        .select({ id: form.id })
        .from(form)
        .where(and(eq(form.workspaceId, workspaceId), ne(form.id, formId)));
      await tx
        .update(webhookEndpoint)
        .set({ allForms: false })
        .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)));
      await addForms(
        tx,
        workspaceId,
        id,
        others.map((f) => f.id),
      );
      return true;
    }
    if (on) {
      await addForms(tx, workspaceId, id, [formId]);
    } else {
      await tx
        .delete(webhookEndpointForm)
        .where(
          and(
            eq(webhookEndpointForm.workspaceId, workspaceId),
            eq(webhookEndpointForm.endpointId, id),
            eq(webhookEndpointForm.formId, formId),
          ),
        );
    }
    return true;
  });
}

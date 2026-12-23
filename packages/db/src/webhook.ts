import { can, type PlanKey, seal } from "@papertwig/core";
import { newWebhookSecret, webhookSecretAad } from "@papertwig/core/webhook";
import {
  WEBHOOK_EVENTS,
  WEBHOOK_LOG_SIZE,
  type WebhookEventName,
} from "@papertwig/core/webhook-rules";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf, lockAccount } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { webhookDelivery, webhookEndpoint } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for outgoing webhooks (Phase 5 slice 4): the owner's endpoints and
// their delivery log. Every statement is scoped by the workspace, so another workspace's
// endpoint or delivery reads as not found. Sending is the jobs Worker's
// (webhook-delivery.ts). A secret leaves here only once, when it is made.

export type WebhookEndpoint = {
  id: string;
  url: string;
  active: boolean;
  /** What it receives (Phase 7 slice 10). */
  events: WebhookEventName[];
  createdAt: Date;
};

export type WebhookDeliveryLine = {
  id: string;
  event: string;
  /** The response, idea, comment or post it is about. */
  submissionId: string | null;
  subjectId: string | null;
  /** A status change's `{ from, to }`. */
  detail: unknown;
  status: "pending" | "delivered" | "failed" | "gone" | "skipped";
  attempts: number;
  lastStatusCode: number | null;
  lastError: string | null;
  lastAttemptAt: Date | null;
  createdAt: Date;
};

const endpointColumns = {
  id: webhookEndpoint.id,
  url: webhookEndpoint.url,
  active: webhookEndpoint.active,
  events: webhookEndpoint.events,
  createdAt: webhookEndpoint.createdAt,
};

/**
 * How many active endpoints of the same account (all of the owner's workspaces; Phase 6b
 * slice 1) were added before this one: within the plan's limit the oldest active ones send.
 * Use it only where `webhook_endpoint` is not aliased.
 */
export const olderActiveEndpoints =
  sql<number>`(select count(*) from webhook_endpoint as earlier where ${inAccountOf(sql`earlier.workspace_id`, sql`webhook_endpoint.workspace_id`)} and earlier.active and (earlier.created_at, earlier.id) < (webhook_endpoint.created_at, webhook_endpoint.id))`.mapWith(
    Number,
  );

/**
 * The workspace's endpoints, oldest first, each with its count of older active endpoints in
 * the account: an active one sends while that is under the plan's limit.
 */
export async function listWebhookEndpoints(
  workspaceId: WorkspaceId,
  db: Db,
): Promise<(WebhookEndpoint & { olderActive: number })[]> {
  return db
    .select({ ...endpointColumns, olderActive: olderActiveEndpoints })
    .from(webhookEndpoint)
    .where(eq(webhookEndpoint.workspaceId, workspaceId))
    .orderBy(asc(webhookEndpoint.createdAt), asc(webhookEndpoint.id));
}

/** The account's endpoints, on or off, in all of the owner's workspaces: what the plan counts. */
export async function accountWebhookCount(workspaceId: WorkspaceId, db: Db | Tx): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(webhookEndpoint)
    .where(inAccountOf(webhookEndpoint.workspaceId, workspaceId));
  return row?.n ?? 0;
}

export type CreateWebhookResult =
  | { ok: true; endpoint: WebhookEndpoint; secret: string }
  | { ok: false; error: "limit_reached"; limit: number };

/**
 * Adds an endpoint for `url` (already checked with core webhookUrl) within the plan's
 * limit, counted across the account under its lock so two at once cannot both take the last
 * place. It receives every event (Phase 7 slice 10). Returns its new secret, the only time
 * it is shown.
 */
export async function createWebhookEndpoint(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  plan: PlanKey,
  url: string,
): Promise<CreateWebhookResult> {
  return db.transaction(async (tx): Promise<CreateWebhookResult> => {
    await lockAccount(tx, workspaceId, "webhook.create");
    const decision = can(plan, "webhook.create", await accountWebhookCount(workspaceId, tx));
    if (!decision.ok) return { ok: false, error: "limit_reached", limit: decision.limit };
    const id = uuidv7();
    const secret = newWebhookSecret();
    const [row] = await tx
      .insert(webhookEndpoint)
      .values({
        id,
        workspaceId,
        url,
        secret: await seal(key, webhookSecretAad(id), secret),
        events: [...WEBHOOK_EVENTS],
      })
      .returning(endpointColumns);
    if (!row) throw new Error("Webhook endpoint insert returned no row");
    return { ok: true, endpoint: row, secret };
  });
}

/** A new secret for the endpoint, replacing the old one at once; null when not found. */
export async function rotateWebhookSecret(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  id: string,
): Promise<string | null> {
  const secret = newWebhookSecret();
  const rows = await db
    .update(webhookEndpoint)
    .set({ secret: await seal(key, webhookSecretAad(id), secret) })
    .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)))
    .returning({ id: webhookEndpoint.id });
  return rows.length > 0 ? secret : null;
}

/** Turns sending on or off. Deliveries due while off are logged as not sent. */
export async function setWebhookActive(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  active: boolean,
): Promise<boolean> {
  const rows = await db
    .update(webhookEndpoint)
    .set({ active })
    .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)))
    .returning({ id: webhookEndpoint.id });
  return rows.length > 0;
}

/** Deletes the endpoint and its log. */
export async function deleteWebhookEndpoint(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<boolean> {
  const rows = await db
    .delete(webhookEndpoint)
    .where(and(eq(webhookEndpoint.workspaceId, workspaceId), eq(webhookEndpoint.id, id)))
    .returning({ id: webhookEndpoint.id });
  return rows.length > 0;
}

/** The endpoints' latest deliveries, newest first, at most WEBHOOK_LOG_SIZE each. */
export async function listWebhookDeliveries(
  workspaceId: WorkspaceId,
  db: Db,
  endpointIds: string[],
): Promise<Map<string, WebhookDeliveryLine[]>> {
  const out = new Map<string, WebhookDeliveryLine[]>();
  // One indexed query per endpoint; a plan has at most a handful (plans.ts).
  for (const endpointId of endpointIds) {
    const rows = await db
      .select({
        id: webhookDelivery.id,
        event: webhookDelivery.event,
        submissionId: webhookDelivery.submissionId,
        subjectId: webhookDelivery.subjectId,
        detail: webhookDelivery.detail,
        status: webhookDelivery.status,
        attempts: webhookDelivery.attempts,
        lastStatusCode: webhookDelivery.lastStatusCode,
        lastError: webhookDelivery.lastError,
        lastAttemptAt: webhookDelivery.lastAttemptAt,
        createdAt: webhookDelivery.createdAt,
      })
      .from(webhookDelivery)
      .where(
        and(
          eq(webhookDelivery.workspaceId, workspaceId),
          eq(webhookDelivery.endpointId, endpointId),
        ),
      )
      .orderBy(desc(webhookDelivery.createdAt), desc(webhookDelivery.id))
      .limit(WEBHOOK_LOG_SIZE);
    out.set(endpointId, rows);
  }
  return out;
}

export type ReplayResult = "queued" | "not_found" | "not_finished";

/**
 * Sends a finished delivery again: a fresh series of tries with the same `webhook-id`,
 * so a receiver that already has it can drop it. A response deleted meanwhile is not sent.
 */
export async function replayWebhookDelivery(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<ReplayResult> {
  const rows = await db
    .update(webhookDelivery)
    .set({ status: "pending", attempts: 0, nextAttemptAt: sql`now()`, deliveredAt: null })
    .where(
      and(
        eq(webhookDelivery.workspaceId, workspaceId),
        eq(webhookDelivery.id, id),
        inArray(webhookDelivery.status, ["delivered", "failed", "skipped"]),
      ),
    )
    .returning({ id: webhookDelivery.id });
  if (rows.length > 0) return "queued";
  const [found] = await db
    .select({ id: webhookDelivery.id })
    .from(webhookDelivery)
    .where(and(eq(webhookDelivery.workspaceId, workspaceId), eq(webhookDelivery.id, id)));
  return found ? "not_finished" : "not_found";
}

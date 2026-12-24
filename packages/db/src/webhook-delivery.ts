import { FeedbackWebhookEvent, type FormDefinition, unseal } from "@papertwig/core";
import { feedbackWebhookBody } from "@papertwig/core/feedback-webhook";
import type { PagesSite } from "@papertwig/core/pages-url";
import { WebhookSecret, webhookBody, webhookSecretAad } from "@papertwig/core/webhook";
import {
  FEEDBACK_EVENTS,
  type FeedbackEventName,
  WEBHOOK_EVENT,
} from "@papertwig/core/webhook-rules";
import { and, arrayContains, asc, eq, inArray, isNotNull, lt, lte, ne, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { readFeedbackWebhook } from "./feedback-webhook.ts";
import type { Db, Tx } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { webhookDelivery, webhookEndpoint, webhookEndpointForm } from "./schema/webhook.ts";
import { olderActiveEndpoints } from "./webhook.ts";

// Sending outgoing webhooks (Phase 5 slice 4; feedback events from Phase 7 slice 10,
// feedback-webhook.ts), for the jobs Worker. Not a tenant
// repository: the workspace comes from the outbox row or the delivery row, never from
// request input. Every statement after that is scoped by it.

/**
 * One pending delivery of the response per active endpoint that receives its form, among
 * the oldest `limit` active ones of the account (the plan's webhooks across all of the
 * owner's workspaces, whatever forms they receive). Running it twice adds nothing. Returns
 * how many were added.
 */
export function fanOutWebhooks(
  tx: Tx,
  workspaceId: string,
  response: NewResponse,
  limit: number,
): Promise<number> {
  return fanOutResponses(tx, workspaceId, [response], limit);
}

type NewResponse = { submissionId: string; createdAt: Date };

/** fanOutWebhooks for several responses of one workspace at once (release.ts). */
export async function fanOutResponses(
  tx: Tx,
  workspaceId: string,
  responses: readonly NewResponse[],
  limit: number,
): Promise<number> {
  if (limit <= 0 || responses.length === 0) return 0;
  const sending = await tx
    .select({ id: webhookEndpoint.id, allForms: webhookEndpoint.allForms })
    .from(webhookEndpoint)
    .where(
      and(
        eq(webhookEndpoint.workspaceId, workspaceId),
        eq(webhookEndpoint.active, true),
        arrayContains(webhookEndpoint.events, [WEBHOOK_EVENT]),
        lt(olderActiveEndpoints, limit),
      ),
    )
    .orderBy(asc(webhookEndpoint.createdAt), asc(webhookEndpoint.id));
  const chosen = sending.filter((e) => !e.allForms).map((e) => e.id);
  const receiving =
    chosen.length === 0
      ? new Set<string>()
      : await endpointsChoosingForm(tx, workspaceId, responses, chosen);
  const deliveries = responses.flatMap((r) =>
    sending
      .filter((e) => e.allForms || receiving.has(`${e.id}/${r.submissionId}`))
      .map((e) => ({
        id: uuidv7(),
        workspaceId,
        endpointId: e.id,
        event: WEBHOOK_EVENT,
        submissionId: r.submissionId,
        submissionCreatedAt: r.createdAt,
        nextAttemptAt: sql`now()`,
      })),
  );
  if (deliveries.length === 0) return 0;
  const rows = await tx
    .insert(webhookDelivery)
    .values(deliveries)
    .onConflictDoNothing({
      target: [webhookDelivery.endpointId, webhookDelivery.submissionId, webhookDelivery.event],
    })
    .returning({ id: webhookDelivery.id });
  return rows.length;
}

// Of `endpointIds` (all_forms off), those that chose each response's form, as
// `<endpoint>/<response>`. A response deleted meanwhile has no form, so none of them.
async function endpointsChoosingForm(
  tx: Tx,
  workspaceId: string,
  responses: readonly NewResponse[],
  endpointIds: string[],
): Promise<Set<string>> {
  const rows = await tx
    .select({ id: webhookEndpointForm.endpointId, submissionId: submission.id })
    .from(webhookEndpointForm)
    .innerJoin(
      submission,
      and(
        eq(submission.workspaceId, webhookEndpointForm.workspaceId),
        eq(submission.formId, webhookEndpointForm.formId),
      ),
    )
    .where(
      and(
        eq(webhookEndpointForm.workspaceId, workspaceId),
        inArray(webhookEndpointForm.endpointId, endpointIds),
        inArray(
          submission.createdAt,
          responses.map((r) => r.createdAt),
        ),
        inArray(
          submission.id,
          responses.map((r) => r.submissionId),
        ),
      ),
    );
  return new Set(rows.map((r) => `${r.id}/${r.submissionId}`));
}

export type ClaimedDelivery = {
  id: string;
  workspaceId: string;
  endpointId: string;
  event: string;
  /** A form response's delivery. */
  submissionId: string | null;
  submissionCreatedAt: Date | null;
  /** A feedback event's (Phase 7 slice 10). */
  subjectId: string | null;
  subjectAt: Date | null;
  detail: unknown;
  /** Tries so far, this one included. */
  attempts: number;
};

/**
 * Takes up to `limit` due deliveries across workspaces, oldest due first, and holds them
 * for `holdMs` (their next_attempt_at moves on), so another run meanwhile does not take
 * them again while this one sends. A run that dies leaves them to be retried after the
 * hold; the try still counts. Rows another run holds are skipped.
 */
export async function claimDueDeliveries(
  db: Db,
  limit: number,
  holdMs: number,
): Promise<ClaimedDelivery[]> {
  return db.transaction(async (tx) => {
    const due = await tx
      .select({ id: webhookDelivery.id })
      .from(webhookDelivery)
      .where(
        and(eq(webhookDelivery.status, "pending"), lte(webhookDelivery.nextAttemptAt, sql`now()`)),
      )
      .orderBy(asc(webhookDelivery.nextAttemptAt))
      .limit(limit)
      .for("update", { skipLocked: true });
    if (due.length === 0) return [];
    return tx
      .update(webhookDelivery)
      .set({
        attempts: sql`${webhookDelivery.attempts} + 1`,
        nextAttemptAt: sql`now() + make_interval(secs => ${holdMs / 1000})`,
        lastAttemptAt: sql`now()`,
      })
      .where(
        and(
          inArray(
            webhookDelivery.id,
            due.map((d) => d.id),
          ),
          eq(webhookDelivery.status, "pending"),
        ),
      )
      .returning({
        id: webhookDelivery.id,
        workspaceId: webhookDelivery.workspaceId,
        endpointId: webhookDelivery.endpointId,
        event: webhookDelivery.event,
        submissionId: webhookDelivery.submissionId,
        submissionCreatedAt: webhookDelivery.submissionCreatedAt,
        subjectId: webhookDelivery.subjectId,
        subjectAt: webhookDelivery.subjectAt,
        detail: webhookDelivery.detail,
        attempts: webhookDelivery.attempts,
      });
  });
}

export type DeliveryTarget =
  | { kind: "endpoint_gone" }
  | { kind: "inactive" }
  | { kind: "gone" }
  | { kind: "send"; url: string; secret: string; body: string };

/**
 * What a claimed delivery needs: its endpoint (secret unsealed) and the body, from what it
 * is about as it is now. A response deleted or moved to Spam since, or a feedback event's
 * idea, comment or post gone (feedback-webhook.ts), is `gone`. `site` makes feedback links,
 * asked for only by those.
 */
export async function readDeliveryTarget(
  db: Db,
  key: CryptoKey,
  site: () => PagesSite,
  d: ClaimedDelivery,
): Promise<DeliveryTarget> {
  const [endpoint] = await db
    .select({
      url: webhookEndpoint.url,
      secret: webhookEndpoint.secret,
      active: webhookEndpoint.active,
    })
    .from(webhookEndpoint)
    .where(
      and(eq(webhookEndpoint.workspaceId, d.workspaceId), eq(webhookEndpoint.id, d.endpointId)),
    );
  if (!endpoint) return { kind: "endpoint_gone" };
  if (!endpoint.active) return { kind: "inactive" };
  const body = await bodyOf(db, site, d);
  if (body === null) return { kind: "gone" };
  const secret = WebhookSecret.parse(
    await unseal(key, webhookSecretAad(d.endpointId), endpoint.secret),
  );
  return { kind: "send", url: endpoint.url, secret, body };
}

const isFeedbackEvent = (event: string): event is FeedbackEventName =>
  (FEEDBACK_EVENTS as readonly string[]).includes(event);

/** The delivery's body; null when what it is about is gone. */
async function bodyOf(db: Db, site: () => PagesSite, d: ClaimedDelivery): Promise<string | null> {
  if (d.event === WEBHOOK_EVENT && d.submissionId && d.submissionCreatedAt) {
    return responseBody(db, d.workspaceId, d.submissionId, d.submissionCreatedAt);
  }
  if (!isFeedbackEvent(d.event) || !d.subjectId || !d.subjectAt) return null;
  const detail = FeedbackWebhookEvent.shape.detail.safeParse(d.detail ?? undefined);
  const event = await readFeedbackWebhook(db, d.workspaceId, site(), {
    event: d.event,
    subjectId: d.subjectId,
    subjectAt: d.subjectAt,
    detail: detail.success ? detail.data : undefined,
  });
  return event && feedbackWebhookBody(event);
}

async function responseBody(
  db: Db,
  workspaceId: string,
  submissionId: string,
  createdAt: Date,
): Promise<string | null> {
  const [row] = await db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      answers: submission.answers,
      hidden: submission.hidden,
      formId: form.id,
      formName: form.name,
      schema: formVersion.schema,
    })
    .from(submission)
    .innerJoin(
      form,
      and(eq(form.workspaceId, submission.workspaceId), eq(form.id, submission.formId)),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, submission.workspaceId),
        eq(formVersion.id, submission.versionId),
      ),
    )
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.createdAt, createdAt),
        eq(submission.id, submissionId),
        eq(submission.status, "accepted"),
      ),
    );
  if (!row) return null;

  const files = await db
    .select({
      id: upload.id,
      name: upload.name,
      size: upload.size,
      contentType: upload.contentType,
    })
    .from(upload)
    .where(
      and(
        eq(upload.workspaceId, workspaceId),
        isNotNull(upload.submissionId),
        eq(upload.submissionId, submissionId),
      ),
    )
    .orderBy(asc(upload.createdAt), asc(upload.id));
  return webhookBody({
    id: row.id,
    createdAt: row.createdAt,
    formId: row.formId,
    formName: row.formName,
    definition: row.schema as FormDefinition,
    answers: row.answers as Record<string, unknown>,
    hidden: row.hidden as Record<string, unknown>,
    files,
  });
}

export type DeliveryOutcome =
  | { status: "delivered"; statusCode: number }
  | { status: "retry"; nextAttemptAt: Date; statusCode: number | null; error: string }
  | { status: "failed" | "gone" | "skipped"; statusCode: number | null; error: string | null };

/** Records how a claimed try went. A delivery replayed or deleted meanwhile is left alone. */
export async function finishDelivery(
  db: Db,
  d: ClaimedDelivery,
  outcome: DeliveryOutcome,
): Promise<void> {
  const set =
    outcome.status === "delivered"
      ? {
          status: "delivered" as const,
          nextAttemptAt: null,
          lastStatusCode: outcome.statusCode,
          lastError: null,
          deliveredAt: sql`now()`,
        }
      : outcome.status === "retry"
        ? {
            nextAttemptAt: outcome.nextAttemptAt,
            lastStatusCode: outcome.statusCode,
            lastError: outcome.error,
          }
        : {
            status: outcome.status,
            nextAttemptAt: null,
            lastStatusCode: outcome.statusCode,
            lastError: outcome.error,
          };
  await db
    .update(webhookDelivery)
    .set(set)
    .where(
      and(
        eq(webhookDelivery.workspaceId, d.workspaceId),
        eq(webhookDelivery.id, d.id),
        eq(webhookDelivery.status, "pending"),
        eq(webhookDelivery.attempts, d.attempts),
      ),
    );
}

/** Deletes up to `limit` finished deliveries older than `olderThanMs`; how many went. */
export async function pruneDeliveries(db: Db, olderThanMs: number, limit: number): Promise<number> {
  const old = db
    .select({ id: webhookDelivery.id })
    .from(webhookDelivery)
    .where(
      and(
        lt(webhookDelivery.createdAt, sql`now() - make_interval(secs => ${olderThanMs / 1000})`),
        ne(webhookDelivery.status, "pending"),
      ),
    )
    .limit(limit);
  const rows = await db
    .delete(webhookDelivery)
    .where(inArray(webhookDelivery.id, old))
    .returning({ id: webhookDelivery.id });
  return rows.length;
}

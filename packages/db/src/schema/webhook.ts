import { WEBHOOK_EVENT, WEBHOOK_EVENTS } from "@papertwig/core/webhook-rules";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { form } from "./form.ts";

// Outgoing webhooks (Phase 5 slice 4; ARCHITECTURE.md, Outgoing webhooks). An endpoint
// receives the events it lists (Phase 7 slice 10; core webhook-rules WEBHOOK_EVENTS):
// endpoints made before then list form responses only, new ones every event. Form
// responses come from every form and waitlist of the workspace, or with all_forms off only
// those in webhook_endpoint_form (Phase 5b). Its signing secret is sealed with
// WEBHOOK_ENCRYPTION_KEY (core seal.ts, bound to the endpoint id).
export const webhookEndpoint = pgTable(
  "webhook_endpoint",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    secret: jsonb("secret").notNull(),
    active: boolean("active").notNull().default(true),
    allForms: boolean("all_forms").notNull().default(true),
    events: text("events", { enum: WEBHOOK_EVENTS })
      .array()
      .notNull()
      .default(sql`array['form.response.created']::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("webhook_endpoint_workspace_id_unique").on(t.workspaceId, t.id),
    index("webhook_endpoint_workspace_created_idx").on(t.workspaceId, t.createdAt),
    check("webhook_endpoint_url_length", sql`char_length(${t.url}) between 9 and 2048`),
    check(
      "webhook_endpoint_events",
      sql`cardinality(${t.events}) >= 1 and ${t.events} <@ array[${sql.raw(
        WEBHOOK_EVENTS.map((e) => `'${e}'`).join(", "),
      )}]::text[]`,
    ),
  ],
);

// The forms an endpoint with all_forms off receives (Phase 5b). Deleting the form or the
// endpoint deletes the row; an endpoint left with none receives nothing until one is added.
export const webhookEndpointForm = pgTable(
  "webhook_endpoint_form",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id").notNull(),
    formId: uuid("form_id").notNull(),
  },
  (t) => [
    primaryKey({ name: "webhook_endpoint_form_pk", columns: [t.endpointId, t.formId] }),
    foreignKey({
      name: "webhook_endpoint_form_endpoint_fk",
      columns: [t.workspaceId, t.endpointId],
      foreignColumns: [webhookEndpoint.workspaceId, webhookEndpoint.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "webhook_endpoint_form_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    index("webhook_endpoint_form_workspace_form_idx").on(t.workspaceId, t.formId),
  ],
);

// One event sent (or to be sent) to one endpoint; its id is the `webhook-id` header, so a
// receiver can drop a repeat. The jobs Worker sends the due ones (after a fan-out, at each
// retry's time, at check runs). A form response's delivery names the response
// (submission_id and its time); a feedback event's (Phase 7 slice 10) names its idea,
// comment or post and when it happened (subject_id, subject_at), with a status change's
// before and after in `detail`. Neither is a foreign key: a deleted one leaves its log
// line, and is never sent. Lines older than 30 days are deleted. Bodies the receiver sends
// back are not kept.
export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    endpointId: uuid("endpoint_id").notNull(),
    event: text("event").notNull(),
    submissionId: uuid("submission_id"),
    submissionCreatedAt: timestamp("submission_created_at", { withTimezone: true }),
    subjectId: uuid("subject_id"),
    subjectAt: timestamp("subject_at", { withTimezone: true }),
    /** A status change's `{ from, to }` (core outbox FeedbackWebhookEvent); nothing else. */
    detail: jsonb("detail"),
    status: text("status", {
      enum: ["pending", "delivered", "failed", "gone", "skipped"],
    })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    /** When a pending delivery is next due; while one is being sent, the end of its hold. */
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastStatusCode: integer("last_status_code"),
    /** A short code (core webhook-rules DELIVERY_ERROR_LABELS), never a receiver's text. */
    lastError: text("last_error"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "webhook_delivery_endpoint_fk",
      columns: [t.workspaceId, t.endpointId],
      foreignColumns: [webhookEndpoint.workspaceId, webhookEndpoint.id],
    }).onDelete("cascade"),
    unique("webhook_delivery_once").on(t.endpointId, t.submissionId, t.event),
    unique("webhook_delivery_subject_once").on(t.endpointId, t.event, t.subjectId, t.subjectAt),
    index("webhook_delivery_workspace_endpoint_created_idx").on(
      t.workspaceId,
      t.endpointId,
      t.createdAt,
    ),
    // The jobs Worker's minute task, across workspaces (global lookups, tenant.test.ts).
    index("webhook_delivery_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'pending'`),
    index("webhook_delivery_created_idx").on(t.createdAt),
    check(
      "webhook_delivery_status",
      sql`${t.status} in ('pending', 'delivered', 'failed', 'gone', 'skipped')`,
    ),
    check(
      "webhook_delivery_pending_due",
      sql`(${t.status} = 'pending') = (${t.nextAttemptAt} is not null)`,
    ),
    check("webhook_delivery_attempts", sql`${t.attempts} >= 0`),
    check("webhook_delivery_event_length", sql`char_length(${t.event}) between 1 and 100`),
    // A form response's delivery, or a feedback event's: one or the other, each whole.
    check(
      "webhook_delivery_subject",
      sql`case when ${t.event} = ${sql.raw(`'${WEBHOOK_EVENT}'`)}
        then ${t.submissionId} is not null and ${t.submissionCreatedAt} is not null
          and ${t.subjectId} is null and ${t.subjectAt} is null
        else ${t.submissionId} is null and ${t.submissionCreatedAt} is null
          and ${t.subjectId} is not null and ${t.subjectAt} is not null end`,
    ),
  ],
);

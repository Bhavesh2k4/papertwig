// Outgoing webhook rules shared by the dashboard's client components and the server. No
// Zod here, so client components may import it (ARCHITECTURE.md, Performance).

/** The longest endpoint URL accepted. */
export const WEBHOOK_URL_MAX = 2048;

/** A new accepted response to a form or waitlist. */
export const WEBHOOK_EVENT = "form.response.created";

/**
 * Acorn Feedback's events (Phase 7 slice 10): an idea submitted or added, an idea's status
 * changed, a comment shown, a changelog post published for the first time.
 */
export const FEEDBACK_EVENTS = [
  "feedback.idea.created",
  "feedback.idea.status_changed",
  "feedback.comment.created",
  "feedback.post.published",
] as const;
export type FeedbackEventName = (typeof FEEDBACK_EVENTS)[number];

/** Every event an endpoint may receive, in the order the dashboard lists them. */
export const WEBHOOK_EVENTS = [WEBHOOK_EVENT, ...FEEDBACK_EVENTS] as const;
export type WebhookEventName = (typeof WEBHOOK_EVENTS)[number];

/** What the dashboard calls each event. */
export const WEBHOOK_EVENT_LABELS: Record<WebhookEventName, string> = {
  "form.response.created": "Form responses",
  "feedback.idea.created": "New ideas",
  "feedback.idea.status_changed": "Idea status changes",
  "feedback.comment.created": "New comments",
  "feedback.post.published": "Changelog posts",
};

/** The most forms one choice of "Only these forms" may name. */
export const WEBHOOK_FORMS_MAX = 1000;

/** Deliveries shown in an endpoint's log, newest first. */
export const WEBHOOK_LOG_SIZE = 50;

export const WEBHOOK_ERRORS = {
  url: "Enter an https:// address on the public internet, such as https://example.com/hooks.",
  limit: "Your plan's webhooks are all in use. Delete one first, or upgrade.",
  plan: "Webhooks come with Starter and Pro.",
  notFound: "That webhook is gone. Reload the page.",
  notAllowed: "Only the workspace owner can change webhooks.",
  replay: "Only a finished delivery can be sent again.",
  noEvents: "Choose at least one event.",
  saveFailed: "Could not save. Try again.",
} as const;

/** What the delivery log says for a status. */
export const DELIVERY_STATUS_LABELS = {
  pending: "Waiting",
  delivered: "Delivered",
  failed: "Failed",
  gone: "Deleted before sending",
  skipped: "Not sent",
} as const;
export type DeliveryStatus = keyof typeof DELIVERY_STATUS_LABELS;

/** What the delivery log says for an error code the jobs Worker stored. */
export const DELIVERY_ERROR_LABELS: Readonly<Record<string, string>> = {
  http: "The endpoint did not answer 2xx",
  redirect: "The endpoint redirected (redirects are not followed)",
  timeout: "No answer within 10 seconds",
  network: "Could not connect",
  dns: "The host name did not resolve",
  blocked_address: "The host resolves to a private or local address",
  url: "The address is not allowed",
  inactive: "The webhook was turned off",
  plan: "The plan has no webhooks",
};

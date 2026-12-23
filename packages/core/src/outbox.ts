import { z } from "zod";
import { IdeaStatus } from "./feedback.ts";
import { NAME_MAX } from "./project-rules.ts";
import { FEEDBACK_EVENTS } from "./webhook-rules.ts";

// Outbox message shapes and rules shared by the app (writes rows) and the jobs Worker
// (processes them). The queue message carries only the row id; everything else is read
// from the row, so a forged message can at most trigger a row that already exists.

export const OutboxTopic = z.enum([
  "auth.magic_link",
  "form.snapshot",
  "snapshot.delete",
  "files.delete",
  "workspace.response_digest",
  "waitlist.verify_email",
  "waitlist.positions",
  "webhook.fanout",
  "domain.check",
  "domain.remove",
  "usage.views_notice",
  "usage.responses_notice",
  "usage.views_alert",
  "response.notify",
  "response.thank_you",
  "workspace.invite",
  "board.snapshot",
  "board.delete",
  "board.verify_email",
  "changelog.notify",
  "board.digest",
  "webhook.feedback",
  "wall.snapshot",
  "wall.delete",
]);
export type OutboxTopic = z.infer<typeof OutboxTopic>;

export const OutboxMessage = z.object({ id: z.uuid() });
export type OutboxMessage = z.infer<typeof OutboxMessage>;

// One delivery plus five queue retries; after that the message goes to the dead-letter
// queue and the sweeper stops re-enqueueing the row.
export const MAX_ATTEMPTS = 6;

// Payload of `auth.magic_link`. Sealed in the row (it holds a live sign-in link).
export const MagicLinkPayload = z.object({ email: z.email(), url: z.url() });
export type MagicLinkPayload = z.infer<typeof MagicLinkPayload>;

// Payload of `form.snapshot` (Phase 3 slice 5): write the form's live version to KV. The
// job reads the version from the database, so a late or repeated job writes what is live.
export const FormSnapshotPayload = z.object({ formId: z.uuid() });
export type FormSnapshotPayload = z.infer<typeof FormSnapshotPayload>;

// Payload of `snapshot.delete`: versions whose form, project or workspace was deleted.
// Their KV copies go; deleting a key that was never written is harmless.
export const SnapshotDeletePayload = z.object({ versionIds: z.array(z.uuid()) });
export type SnapshotDeletePayload = z.infer<typeof SnapshotDeletePayload>;

// Payload of `files.delete` (Phase 3 slice 6): forms whose form, project or workspace was
// deleted. Their stored files go (by key prefix, under the row's workspace); their upload
// rows already went with the form. Deleting what is already gone is harmless. Phase 8
// slice 1 adds projects, for their testimonials' avatars; rows from before have none.
// Slice 3 adds single avatars, of testimonials the owner deleted (at most 100 a job).
export const FilesDeletePayload = z
  .object({
    formIds: z.array(z.uuid()).default([]),
    projectIds: z.array(z.uuid()).default([]),
    avatars: z
      .array(z.object({ projectId: z.uuid(), testimonialId: z.uuid() }))
      .max(100)
      .default([]),
  })
  .refine((p) => p.formIds.length + p.projectIds.length + p.avatars.length > 0);
export type FilesDeletePayload = z.infer<typeof FilesDeletePayload>;

// Payload of `workspace.response_digest` (Phase 3 slice 9): the daily summary email to the
// workspace's owners of its accepted responses not yet in a summary. The jobs Worker
// writes one row per workspace with such responses at RESPONSE_DIGEST_CRON; `day` (UTC) is
// for logs only. A job takes whatever is waiting when it runs, so a second row for the same
// workspace finds nothing and sends nothing.
export const ResponseDigestPayload = z.object({ day: z.iso.date() });
export type ResponseDigestPayload = z.infer<typeof ResponseDigestPayload>;
// Payload of `waitlist.verify_email` (Phase 4 slice 2): the link that confirms a waitlist
// signup's email. Sealed in the row (it holds a live link and the address). The row's
// workspace pays for the email (the monthly allowance, plans.ts); `formName` names the
// waitlist in the email.
export const WaitlistVerifyPayload = z.object({
  email: z.email(),
  url: z.url(),
  formName: z.string().min(1).max(NAME_MAX),
});
export type WaitlistVerifyPayload = z.infer<typeof WaitlistVerifyPayload>;

// Payload of `waitlist.positions` (Phase 4 slice 4): rank the waitlist's confirmed entries
// again. The jobs Worker writes it for waitlists that changed, at most once a minute each
// (core waitlist-position.ts), when nudged (below); the job reads the entries as they are
// then.
export const WaitlistPositionsPayload = z.object({ formId: z.uuid() });
export type WaitlistPositionsPayload = z.infer<typeof WaitlistPositionsPayload>;

// Payload of `board.snapshot` (Phase 7): build the board's public copy from the database and
// write it to KV (`board/<project slug>`). The job reads the board as it is then, so a late
// or repeated job writes what is current.
export const BoardSnapshotPayload = z.object({ boardId: z.uuid() });
export type BoardSnapshotPayload = z.infer<typeof BoardSnapshotPayload>;

// Payload of `board.delete`: projects whose board went with them (the project or the
// workspace was deleted). Their KV copies go; deleting a key never written is harmless.
export const BoardDeletePayload = z.object({ projectSlugs: z.array(z.string().min(1)).min(1) });
export type BoardDeletePayload = z.infer<typeof BoardDeletePayload>;

// Payload of `wall.snapshot` (Phase 8 slice 7): build a testimonial wall's public copy and
// write it to KV (`wall/<project slug>/<wall slug>`). As for boards, the job reads the wall
// as it is then, so a late or repeated job writes what is current.
export const WallSnapshotPayload = z.object({ wallId: z.uuid() });
export type WallSnapshotPayload = z.infer<typeof WallSnapshotPayload>;

// Payload of `wall.delete`: walls deleted or moved to another address (`walls`), and
// projects deleted with all their walls (`projectSlugs`, by key prefix). Their KV copies
// go; deleting a key never written is harmless.
const WallKey = z.object({ projectSlug: z.string().min(1), wallSlug: z.string().min(1) });
export const WallDeletePayload = z
  .object({
    walls: z.array(WallKey).max(100).default([]),
    projectSlugs: z.array(z.string().min(1)).default([]),
  })
  .refine((p) => p.walls.length + p.projectSlugs.length > 0);
export type WallDeletePayload = z.infer<typeof WallDeletePayload>;

// Payload of `board.verify_email` (Phase 7 slice 1b): the link that confirms a voter's
// email and this browser's waiting votes. Sealed in the row (a live link and the address).
// The row's workspace pays for the email (the month's allowance, plans.ts).
export const BoardVerifyPayload = z.object({
  email: z.email(),
  url: z.url(),
  projectName: z.string().min(1).max(NAME_MAX),
  /** What the link confirms (slice 4); rows written before say nothing: a vote. */
  kind: z.enum(["vote", "comment"]).default("vote"),
});
export type BoardVerifyPayload = z.infer<typeof BoardVerifyPayload>;

// Queue messages that are not outbox rows: a task for the jobs Worker, carrying nothing
// about any workspace (each task reads what is due itself). Only our Workers can send to
// the queue. The positions nudge follows a confirm or a removal on a waitlist, a minute
// late, so a burst of them finds the waitlists' jobs due (DECISIONS 2026-12-18).
export const PositionsNudge = z.object({ task: z.literal("positions.queue") });
export type PositionsNudge = z.infer<typeof PositionsNudge>;
export const POSITIONS_NUDGE: PositionsNudge = { task: "positions.queue" };
export const POSITIONS_NUDGE_DELAY_S = 60;

// Shows what a plan's limit held back and now has room for (Phase 9 slice 5; core
// release.ts): sent every hour, and as soon as a plan changes. `emails` also sends some of
// the confirmation emails held back; only the hourly one does, so they keep their pace.
export const ReleaseTask = z.object({ task: z.literal("limits.release"), emails: z.boolean() });
export type ReleaseTask = z.infer<typeof ReleaseTask>;
export const RELEASE_NOW: ReleaseTask = { task: "limits.release", emails: false };

/** Every day at 08:00 UTC (owner, 2026-12-10). */
export const RESPONSE_DIGEST_CRON = "0 8 * * *";

// Thrown by a handler when retrying cannot help (for example a 4xx from the email API).
export class PermanentError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "PermanentError";
    this.code = code;
  }
}

// A short code safe to store and log: the error class or permanent code, never a message.
export function errorCode(err: unknown): string {
  const name =
    err instanceof PermanentError ? err.code : err instanceof Error ? err.name : "unknown";
  return name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "unknown";
}

// Payload of `webhook.fanout` (Phase 5 slice 4): a new accepted response, written with it
// only when its workspace's plan has webhooks and the workspace has one turned on. The job
// adds one delivery per active endpoint (db webhook-delivery.ts); the response is read
// again when each is sent, so a deleted one is never sent.
export const WebhookFanoutPayload = z.object({
  submissionId: z.uuid(),
  createdAt: z.iso.datetime(),
});
export type WebhookFanoutPayload = z.infer<typeof WebhookFanoutPayload>;

// Payload of `webhook.feedback` (Phase 7 slice 10): Acorn Feedback events, written in the
// transaction that made them, only when the workspace has an active endpoint for one of
// them. The job adds a delivery per endpoint that receives each event (db
// feedback-webhook.ts); its idea, comment or post is read again when each is sent, so a
// deleted or hidden one is never sent. `subjectAt` is when it happened (an idea's status
// change, a post's first publish), so one change is one delivery however often it is
// queued. `detail` is a status change's before and after.
export const FeedbackWebhookEvent = z.object({
  event: z.enum(FEEDBACK_EVENTS),
  subjectId: z.uuid(),
  subjectAt: z.iso.datetime(),
  detail: z.object({ from: IdeaStatus, to: IdeaStatus }).optional(),
});
export type FeedbackWebhookEvent = z.infer<typeof FeedbackWebhookEvent>;

/** Events in one job; more (a voter confirming many comments at once) make more jobs. */
export const FEEDBACK_EVENTS_PER_JOB = 25;

export const WebhookFeedbackPayload = z.object({
  events: z.array(FeedbackWebhookEvent).min(1).max(FEEDBACK_EVENTS_PER_JOB),
});
export type WebhookFeedbackPayload = z.infer<typeof WebhookFeedbackPayload>;

// Payload of `response.notify` and `response.thank_you` (Phase 6 slice 4b): emails about
// one accepted response, written in its transaction when the published form has them on
// and the plan has them. The job reads the response, its version and the plan again.
export const ResponseEmailPayload = z.object({
  submissionId: z.uuid(),
  createdAt: z.iso.datetime(),
});
export type ResponseEmailPayload = z.infer<typeof ResponseEmailPayload>;

/**
 * Instant and thank-you emails stop for a form that had this many accepted responses in the
 * hour before (owner, 2026-12-17); the daily summary still counts them.
 */
export const RESPONSE_EMAILS_PER_HOUR = 100;
/** One thank-you email per address per form in this long. */
export const THANK_YOU_EVERY_MS = 24 * 60 * 60 * 1000;

// Payload of `domain.check` (Phase 6 slice 6): look at one custom domain now, for the
// dashboard's add, Check now and Reconnect. While it is not live, the job writes the next
// one, DOMAIN_FOLLOW_DELAY_S later, `round` counting up to DOMAIN_FOLLOW_ROUNDS (an hour);
// then the jobs Worker's regular check takes over. Only the jobs Worker holds the
// Cloudflare token. A check of a domain that is gone does nothing.
export const DOMAIN_FOLLOW_ROUNDS = 12;
export const DOMAIN_FOLLOW_DELAY_S = 5 * 60;
export const DomainCheckPayload = z.object({
  domainId: z.uuid(),
  round: z.number().int().min(0).max(DOMAIN_FOLLOW_ROUNDS).optional(),
});
export type DomainCheckPayload = z.infer<typeof DomainCheckPayload>;

// Payload of `domain.remove`: custom domains whose row is gone (removed, or with their
// project or workspace). Each comes off Cloudflare (when it got that far) and out of the
// pages Worker's host list. Removing what is already gone is harmless.
export const DomainRemovePayload = z.object({
  domains: z
    .array(z.object({ hostname: z.string().min(1).max(253), providerId: z.string().nullable() }))
    .min(1),
});
export type DomainRemovePayload = z.infer<typeof DomainRemovePayload>;

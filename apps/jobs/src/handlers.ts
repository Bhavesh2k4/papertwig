import {
  BoardDeletePayload,
  BoardSnapshotPayload,
  BoardVerifyPayload,
  DOMAIN_FOLLOW_DELAY_S,
  DOMAIN_FOLLOW_ROUNDS,
  DomainCheckPayload,
  DomainRemovePayload,
  FilesDeletePayload,
  FormSnapshotPayload,
  MAGIC_LINK_MINUTES,
  MagicLinkPayload,
  type OutboxMessage,
  PermanentError,
  type PositionsNudge,
  type ReleaseTask,
  ResponseDigestPayload,
  SnapshotDeletePayload,
  WaitlistPositionsPayload,
  WaitlistVerifyPayload,
  WallDeletePayload,
  WallSnapshotPayload,
  WebhookFanoutPayload,
  WebhookFeedbackPayload,
} from "@papertwig/core";
import { InvitePayload } from "@papertwig/core/invite";
import { nextPlan, PLANS, type PlanKey } from "@papertwig/core/plans";
import {
  ResponsesNoticePayload,
  ViewsAlertPayload,
  ViewsNoticePayload,
} from "@papertwig/core/usage-notice";
import type { FeedbackEvent } from "@papertwig/db/feedback-webhook";
import type { OutboxHandlers, Tx } from "@papertwig/db/outbox";
import type { ResponseDigest } from "@papertwig/db/response-digest";
import {
  boardVerifyEmail,
  type EmailContent,
  IDEMPOTENCY_KEY_USED,
  inviteEmail,
  magicLinkEmail,
  responseDigestEmail,
  responsesNoticeEmail,
  type SendResult,
  viewsNoticeEmail,
  waitlistVerifyEmail,
} from "@papertwig/email";
import {
  avatarKey,
  deleteFiles,
  deleteFilesUnder,
  type FileStore,
  formFilesPrefix,
  projectAvatarsPrefix,
} from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import {
  deleteBoards,
  deleteSnapshots,
  deleteWalls,
  type SnapshotStore,
  writeBoard,
  writeChangelog,
  writeIdeaComments,
  writeSnapshot,
  writeWall,
} from "@papertwig/platform/snapshots";
import { type ChangelogNoticeDeps, changelogNoticeHandlers } from "./changelog-notice.ts";
import { type FeedbackDigestDeps, feedbackDigestHandlers } from "./feedback-digest.ts";
import { type ResponseEmailDeps, responseEmailHandlers } from "./response-emails.ts";
import { logSendFailure } from "./send-failure.ts";

type Send = (
  message: { from: string; to: string } & EmailContent,
  idempotencyKey: string,
) => Promise<SendResult>;

/** The form's live version, read with the form locked; null when gone or unpublished. */
type ReadLive = (
  tx: Tx,
  workspaceId: string,
  formId: string,
) => Promise<{ versionId: string; schema: unknown } | null>;

/** Clears the board's waiting mark and reads it, in `tx` (db public-board.ts); null if gone. */
/** Takes a testimonial wall for its copy (db wall-build.ts); null when it is gone. */
type TakeWall = (
  tx: Tx,
  wallId: string,
) => Promise<{ projectSlug: string; wallSlug: string; snapshot: unknown } | null>;

type TakeBoard = (
  tx: Tx,
  boardId: string,
) => Promise<{
  projectSlug: string;
  snapshot: unknown;
  /** Its ideas' comments to write again (slice 4); null deletes that idea's copy. */
  comments: { ideaId: string; copy: unknown }[];
  /** The changelog to write (slice 6); undefined when it didn't change. */
  changelog: unknown;
} | null>;

/** Takes the workspace's responses not yet in a summary, in `tx` (db response-digest.ts). */
type ClaimDigest = (tx: Tx, workspaceId: string) => Promise<ResponseDigest | null>;

/** The workspace's owners with a verified address (db response-digest.ts). */
type Owners = (tx: Tx, workspaceId: string) => Promise<{ userId: string; email: string }[]>;

/** Takes one email from the workspace's monthly allowance in `tx`; false when none is left. */
type TakeEmail = (tx: Tx, workspaceId: string) => Promise<boolean>;

/** Marks the signup or voter whose link `url` is: its email waits (db held-email.ts). */
type Hold = (tx: Tx, workspaceId: string, url: string) => Promise<void>;

/** Emails us, not a customer; one with the same key is sent once (index.ts). */
type Alert = (alert: { subject: string; lines: string[] }, idempotencyKey: string) => Promise<void>;

/** Ranks the waitlist's confirmed entries again in `tx`; how many positions it wrote. */
type Recalculate = (tx: Tx, workspaceId: string, formId: string) => Promise<number>;

/** Checks one custom domain in `tx` (db custom-domain-check.ts); null while domains are off. */
type CheckDomain = (tx: Tx, workspaceId: string, domainId: string) => Promise<string | null>;

/** Takes domains off Cloudflare and the host list; false while domains are off. */
type RemoveDomains = (domains: DomainRemovePayload["domains"]) => Promise<boolean>;

/** Adds the response's deliveries within the workspace's plan (db webhook-delivery.ts). */
type FanOut = (
  tx: Tx,
  workspaceId: string,
  response: { submissionId: string; createdAt: Date },
) => Promise<number>;

/** Adds the feedback events' deliveries (Phase 7 slice 10); how many. */
type FanOutFeedback = (tx: Tx, workspaceId: string, events: FeedbackEvent[]) => Promise<number>;

/** Writes the next `domain.check` row for the domain in `tx`; its id. */
type FollowDomain = (tx: Tx, workspaceId: string, payload: DomainCheckPayload) => Promise<string>;

/** Starts a webhook send (index.ts). */
export const WEBHOOKS_SEND = { task: "webhooks.send" } as const;

/**
 * A queue message to send once the batch's transactions are done, after `delaySeconds`.
 * Lost if the Worker stops first: the regular checks find the work anyway.
 */
export type Later = (
  body: OutboxMessage | typeof WEBHOOKS_SEND | PositionsNudge | ReleaseTask,
  delaySeconds: number,
) => void;

/** Domain check outcomes that mean "not live yet, keep looking" (db custom-domain-check.ts). */
const NOT_LIVE_YET = new Set(["waiting_txt", "dns_failed", "connecting"]);

// One handler per outbox topic. Each must be safe to run twice for the same job id.
export function createHandlers(deps: {
  send: Send;
  from: string;
  kv: SnapshotStore;
  readLive: ReadLive;
  takeBoard: TakeBoard;
  takeWall: TakeWall;
  files: FileStore;
  claimDigest: ClaimDigest;
  owners: Owners;
  plan: (tx: Tx, workspaceId: string) => Promise<PlanKey>;
  takeEmail: TakeEmail;
  holdEntry: Hold;
  holdVoter: Hold;
  alert: Alert;
  recalculatePositions: Recalculate;
  fanOutWebhooks: FanOut;
  fanOutFeedbackWebhooks: FanOutFeedback;
  checkDomain: CheckDomain;
  followDomain: FollowDomain;
  removeDomains: RemoveDomains;
  later: Later;
  /** The app's origin, for the links to the responses. */
  appUrl: string;
  readResponse: ResponseEmailDeps["readResponse"];
  acceptedBetween: ResponseEmailDeps["acceptedBetween"];
  addressAnsweredBetween: ResponseEmailDeps["addressAnsweredBetween"];
  noticeBatch: ChangelogNoticeDeps["noticeBatch"];
  recordNotices: ChangelogNoticeDeps["recordNotices"];
  stopNotices: ChangelogNoticeDeps["stopNotices"];
  queueNotice: ChangelogNoticeDeps["queueNotice"];
  sendBatch: ChangelogNoticeDeps["sendBatch"];
  voterKey: ChangelogNoticeDeps["voterKey"];
  digestBatch: FeedbackDigestDeps["digestBatch"];
  advanceDigest: FeedbackDigestDeps["advanceDigest"];
  stopDigest: FeedbackDigestDeps["stopDigest"];
  queueDigest: FeedbackDigestDeps["queueDigest"];
  pagesSite: FeedbackDigestDeps["pagesSite"];
}): OutboxHandlers {
  /** One email to each of the workspace's owners; `kind`, the job and the owner make its key. */
  const emailOwners = async (
    jobId: string,
    tx: Tx,
    workspaceId: string,
    content: EmailContent,
    kind: string,
  ): Promise<void> => {
    let refused: string | null = null;
    let sent = 0;
    for (const to of await deps.owners(tx, workspaceId)) {
      const result = await deps.send(
        { from: deps.from, to: to.email, ...content },
        `${kind}/${jobId}/${to.userId}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED) {
        sent += 1;
        continue;
      }
      logSendFailure(jobId, result);
      if (!result.permanent) throw new Error("email send failed");
      refused = result.code;
    }
    if (sent === 0 && refused) throw new PermanentError(refused);
  };
  return {
    ...responseEmailHandlers(deps),
    ...changelogNoticeHandlers(deps),
    ...feedbackDigestHandlers(deps),
    // Copies whatever version is live now, so a late, repeated or out-of-order job still
    // writes the right thing. The form stays locked until the outbox transaction commits,
    // after the write (see readSnapshotSource).
    "form.snapshot": async (job, tx) => {
      const parsed = FormSnapshotPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const live = await deps.readLive(tx, job.workspaceId, parsed.data.formId);
      if (!live) return; // deleted or never published: its delete job cleans up
      await writeSnapshot(deps.kv, live.versionId, live.schema);
    },
    "snapshot.delete": async (job) => {
      const parsed = SnapshotDeletePayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      await deleteSnapshots(deps.kv, parsed.data.versionIds);
    },
    // Writes the board as it is now, so a late or repeated job writes what is current. The
    // board row stays locked until the job commits, after the write (takeBoardForSnapshot).
    "board.snapshot": async (job, tx) => {
      const parsed = BoardSnapshotPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const built = await deps.takeBoard(tx, parsed.data.boardId);
      if (!built) return; // deleted with its project: its board.delete job cleans up
      await writeBoard(deps.kv, built.projectSlug, built.snapshot);
      for (const c of built.comments) {
        await writeIdeaComments(deps.kv, built.projectSlug, c.ideaId, c.copy);
      }
      if (built.changelog !== undefined) {
        await writeChangelog(deps.kv, built.projectSlug, built.changelog);
      }
    },
    "board.delete": async (job) => {
      const parsed = BoardDeletePayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      await deleteBoards(deps.kv, parsed.data.projectSlugs);
    },
    // A testimonial wall (Phase 8 slice 7), written as it is now, as boards are; the wall row
    // stays locked until the job commits, after the write (takeWallForSnapshot).
    "wall.snapshot": async (job, tx) => {
      const parsed = WallSnapshotPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const built = await deps.takeWall(tx, parsed.data.wallId);
      if (!built) return; // deleted: its wall.delete job cleans up
      await writeWall(deps.kv, built.projectSlug, built.wallSlug, built.snapshot);
    },
    "wall.delete": async (job) => {
      const parsed = WallDeletePayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      await deleteWalls(deps.kv, parsed.data.walls, parsed.data.projectSlugs);
    },
    // A vote's confirmation link (Phase 7 slice 1b), as for a waitlist signup: from the
    // account's email allowance; over it, the vote waits and the voter is marked, so a fresh
    // link goes out once there are emails again (Phase 9 slice 5).
    "board.verify_email": async (job, tx) => {
      const parsed = BoardVerifyPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      if (!(await deps.takeEmail(tx, job.workspaceId))) {
        await deps.holdVoter(tx, job.workspaceId, parsed.data.url);
        log.info("board.verify_email.over_allowance", { jobId: job.id });
        return;
      }
      const { email, url, projectName, kind } = parsed.data;
      const result = await deps.send(
        { from: deps.from, to: email, ...boardVerifyEmail({ projectName, url, kind }) },
        `board-verify/${job.id}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED) return;
      logSendFailure(job.id, result);
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
    // The forms' rows are gone; their files in R2 go by prefix, under the workspace the
    // outbox row names (never one from the payload).
    "files.delete": async (job) => {
      const parsed = FilesDeletePayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      for (const formId of parsed.data.formIds) {
        await deleteFilesUnder(deps.files, formFilesPrefix(job.workspaceId, formId));
      }
      // Testimonials' avatars (Phase 8 slice 1), by project.
      for (const projectId of parsed.data.projectIds) {
        await deleteFilesUnder(deps.files, projectAvatarsPrefix(job.workspaceId, projectId));
      }
      // Single avatars of deleted testimonials (slice 3), by their exact keys.
      const ws = job.workspaceId;
      const keys = parsed.data.avatars.map((a) => avatarKey(ws, a.projectId, a.testimonialId));
      if (keys.length > 0) await deleteFiles(deps.files, keys);
    },
    // The daily summary: emails each owner once per job about the responses this job takes.
    // They are taken inside a savepoint, so a failure puts them back for the next try, even
    // when the outbox row itself is closed as permanently failed. A temporary failure
    // retries the job; owners already emailed are not emailed twice (key: job and owner).
    "workspace.response_digest": async (job, tx) => {
      const parsed = ResponseDigestPayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      await tx.transaction(async (sp) => {
        const digest = await deps.claimDigest(sp, workspaceId);
        if (!digest || digest.recipients.length === 0) return;
        const content = responseDigestEmail({
          total: digest.total,
          forms: digest.forms.map((f) => ({
            name: f.name,
            count: f.count,
            url: new URL(`/dashboard/forms/${f.formId}/responses`, deps.appUrl).href,
          })),
          dashboardUrl: new URL("/dashboard", deps.appUrl).href,
        });
        let sent = 0;
        let refused: string | null = null;
        for (const to of digest.recipients) {
          const result = await deps.send(
            { from: deps.from, to: to.email, ...content },
            `response-digest/${job.id}/${to.userId}`,
          );
          if (result.ok || result.code === IDEMPOTENCY_KEY_USED) {
            sent += 1;
            continue;
          }
          logSendFailure(job.id, result);
          if (!result.permanent) throw new Error("email send failed");
          refused = result.code; // this address cannot get it; the others still do
        }
        if (sent === 0 && refused) throw new PermanentError(refused);
      });
    },
    // Views past 80% or 100% of the month's (Phase 6 slice 4b), to the row's workspace's
    // owners, once each (key: job and owner). Like the summary, it costs no email of the
    // month. The plan's name is today's; the numbers are those it was queued with.
    "usage.views_notice": async (job, tx) => {
      const parsed = ViewsNoticePayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const content = viewsNoticeEmail({
        ...parsed.data,
        planName: PLANS[await deps.plan(tx, workspaceId)].name,
        planUrl: new URL("/dashboard/settings/plan", deps.appUrl).href,
      });
      await emailOwners(job.id, tx, workspaceId, content, "views-notice");
    },
    // The month's responses at 80% or 100%, or forms stopped by too many locked ones (Phase 9
    // slice 5; db responses-notice.ts). Ours, so not from the customer's emails.
    "usage.responses_notice": async (job, tx) => {
      const parsed = ResponsesNoticePayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const plan = await deps.plan(tx, workspaceId);
      const content = responsesNoticeEmail({
        ...parsed.data,
        planName: PLANS[plan].name,
        upgradeTo: nextPlan(plan)?.name ?? null,
        planUrl: new URL("/dashboard/settings/plan", deps.appUrl).href,
      });
      await emailOwners(job.id, tx, workspaceId, content, "responses-notice");
    },
    // An account far past its views (Phase 9 slice 5): one email a month to us, not to the
    // customer, whose pages stay up. The workspace's id, a plan and numbers only.
    "usage.views_alert": async (job, tx) => {
      const parsed = ViewsAlertPayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const { period, used, limit } = parsed.data;
      const plan = PLANS[await deps.plan(tx, workspaceId)].name;
      const n = (value: number) => value.toLocaleString("en-US");
      await deps.alert(
        {
          subject: `An account is at ${Math.floor(used / limit)} times its views`,
          lines: [
            `Workspace ${workspaceId} and its owner's others had ${n(used)} views in ${period}. Their plan, ${plan}, includes ${n(limit)}.`,
            "Their pages stay up, and the owner had the usual notices at 80% and 100%. Decide whether to write to them. You get this once a month for each account.",
          ],
        },
        `views-alert/${job.id}`,
      );
    },
    // A waitlist signup's confirmation link (Phase 4 slice 2). It costs one email of the
    // workspace's month (the row's workspace, never the payload's); with none left it is
    // not sent and the entry is marked, so a fresh link goes out once there are emails again
    // (Phase 9 slice 5). A failed send rolls the count back with the job's transaction; a
    // retry is not sent twice (key: job).
    "waitlist.verify_email": async (job, tx) => {
      const parsed = WaitlistVerifyPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      if (!(await deps.takeEmail(tx, job.workspaceId))) {
        await deps.holdEntry(tx, job.workspaceId, parsed.data.url);
        log.info("waitlist.verify_email.over_allowance", { jobId: job.id });
        return;
      }
      const { email, url, formName } = parsed.data;
      const result = await deps.send(
        { from: deps.from, to: email, ...waitlistVerifyEmail({ formName, url }) },
        `waitlist-verify/${job.id}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED) return;
      logSendFailure(job.id, result);
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
    // Positions (Phase 4 slice 4), for the waitlist on the row's workspace (never the
    // payload's). A deleted waitlist has no entries, so nothing is written. Running twice
    // writes nothing the second time.
    "waitlist.positions": async (job, tx) => {
      const parsed = WaitlistPositionsPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const written = await deps.recalculatePositions(tx, job.workspaceId, parsed.data.formId);
      log.info("waitlist.positions", { jobId: job.id, written });
    },
    // A new response's webhook deliveries (Phase 5 slice 4), for the row's workspace (never
    // the payload's), then a send once they are saved. Running twice adds nothing.
    "webhook.fanout": async (job, tx) => {
      const parsed = WebhookFanoutPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const added = await deps.fanOutWebhooks(tx, job.workspaceId, {
        submissionId: parsed.data.submissionId,
        createdAt: new Date(parsed.data.createdAt),
      });
      if (added > 0) deps.later(WEBHOOKS_SEND, 0);
      log.info("webhook.fanout", { jobId: job.id, added });
    },
    // Acorn Feedback events' webhook deliveries (Phase 7 slice 10), for the row's workspace
    // (never the payload's), then a send. Running twice adds nothing.
    "webhook.feedback": async (job, tx) => {
      const parsed = WebhookFeedbackPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const added = await deps.fanOutFeedbackWebhooks(
        tx,
        job.workspaceId,
        parsed.data.events.map((e) => ({ ...e, subjectAt: new Date(e.subjectAt) })),
      );
      if (added > 0) deps.later(WEBHOOKS_SEND, 0);
      log.info("webhook.feedback", { jobId: job.id, added });
    },
    // A custom domain checked now (added, Check now, Reconnect; Phase 6 slice 6), the row's
    // workspace's only. Not live yet, it is looked at again every 5 minutes for an hour (core
    // DOMAIN_FOLLOW_ROUNDS), then by the regular check. With domains off here (no
    // Cloudflare token) the job just ends.
    "domain.check": async (job, tx) => {
      const parsed = DomainCheckPayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const { domainId, round = 0 } = parsed.data;
      const outcome = await deps.checkDomain(tx, job.workspaceId, domainId);
      let next: number | undefined;
      if (outcome && NOT_LIVE_YET.has(outcome) && round < DOMAIN_FOLLOW_ROUNDS) {
        next = round + 1;
        const id = await deps.followDomain(tx, job.workspaceId, { domainId, round: next });
        deps.later({ id }, DOMAIN_FOLLOW_DELAY_S);
      }
      log.info("domain.check", { jobId: job.id, outcome: outcome ?? "off", round, next });
    },
    // Removed domains off Cloudflare and the pages Worker's host list. With domains off here
    // it fails, to be retried: the hostnames must not stay at Cloudflare.
    "domain.remove": async (job) => {
      const parsed = DomainRemovePayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      if (!(await deps.removeDomains(parsed.data.domains))) throw new Error("domains off");
      log.info("domain.remove", { jobId: job.id, domains: parsed.data.domains.length });
    },
    // An invite to a workspace (Phase 6b slice 3b). Not counted against the month's emails:
    // invites have their own daily cap, taken when the owner sent them.
    "workspace.invite": async (job) => {
      const parsed = InvitePayload.safeParse(job.data);
      if (!parsed.success || !job.workspaceId) throw new PermanentError("invalid_payload");
      const { email, url, workspaceName, inviterName } = parsed.data;
      const result = await deps.send(
        { from: deps.from, to: email, ...inviteEmail({ url, workspaceName, inviterName }) },
        `invite/${job.id}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED) return;
      logSendFailure(job.id, result);
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
    "auth.magic_link": async (job) => {
      const parsed = MagicLinkPayload.safeParse(job.data);
      if (!parsed.success) throw new PermanentError("invalid_payload");
      const { email, url } = parsed.data;
      const result = await deps.send(
        {
          from: deps.from,
          to: email,
          ...magicLinkEmail({ url, to: email, minutes: MAGIC_LINK_MINUTES }),
        },
        `magic-link/${job.id}`,
      );
      if (result.ok) return;
      logSendFailure(job.id, result);
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
  };
}

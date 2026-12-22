import { PermanentError } from "@papertwig/core";
import {
  ChangelogNotifyPayload,
  NOTICE_BATCH,
  UNSUBSCRIBE_CONFIRM_PATH,
  unsubscribeUrl,
} from "@papertwig/core/changelog-notice";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import type { NoticeBatch } from "@papertwig/db/changelog-notice";
import type { OutboxHandlers, Tx } from "@papertwig/db/outbox";
import {
  type BatchMessage,
  IDEMPOTENCY_KEY_USED,
  type SendResult,
  shippedEmail,
  unsubscribeHeaders,
} from "@papertwig/email";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";
import { logSendFailure } from "./send-failure.ts";

export type ChangelogNoticeDeps = {
  from: string;
  plan: (tx: Tx, workspaceId: string) => Promise<PlanKey>;
  takeEmail: (tx: Tx, workspaceId: string) => Promise<boolean>;
  /** db takeNoticeBatch: locks the post until the job's transaction ends. */
  noticeBatch: (tx: Tx, workspaceId: string, postId: string, limit: number) => Promise<NoticeBatch>;
  recordNotices: (tx: Tx, workspaceId: string, postId: string, voterIds: string[]) => Promise<void>;
  stopNotices: (tx: Tx, workspaceId: string, postId: string) => Promise<void>;
  /** Writes the next `changelog.notify` row in `tx`; its id. */
  queueNotice: (tx: Tx, workspaceId: string, payload: ChangelogNotifyPayload) => Promise<string>;
  sendBatch: (
    messages: BatchMessage[],
    idempotencyKey: string,
  ) => Promise<SendResult & { refused?: number }>;
  voterKey: () => Promise<CryptoKey>;
  later: Later;
};

// A published changelog post's emails to the voters of the ideas it shipped (Phase 7 slice
// 7; DECISIONS 2026-12-22): on paid plans, from the month's allowance, once per voter per
// post. Each job sends one batch of up to NOTICE_BATCH and queues the next while more are
// left, so a run stays within a Worker's subrequests. Before the post's `notify_after` it
// queues itself for then; a post unpublished meanwhile sends nothing. With the allowance
// gone it stops and the owner sees it; the rest are not sent later.
export function changelogNoticeHandlers(
  deps: ChangelogNoticeDeps,
): Pick<OutboxHandlers, "changelog.notify"> {
  return {
    "changelog.notify": async (job, tx) => {
      const parsed = ChangelogNotifyPayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const { postId, site } = parsed.data;
      if (!hasFeature(await deps.plan(tx, workspaceId), "shippedEmails")) return;
      const batch = await deps.noticeBatch(tx, workspaceId, postId, NOTICE_BATCH);
      if (batch.state === "gone") return;
      if (batch.state === "wait") {
        const id = await deps.queueNotice(tx, workspaceId, parsed.data);
        deps.later({ id }, batch.seconds);
        return;
      }
      const taken: typeof batch.recipients = [];
      let stopped = false;
      for (const r of batch.recipients) {
        if (!(await deps.takeEmail(tx, workspaceId))) {
          stopped = true;
          break;
        }
        taken.push(r);
      }
      if (taken.length > 0) {
        const key = await deps.voterKey();
        const postUrl = new URL(`/changelog/${batch.post.slug}`, site).href;
        const messages: BatchMessage[] = [];
        for (const r of taken) {
          const page = await unsubscribeUrl(key, site, r.voterId);
          const oneClick = await unsubscribeUrl(key, site, r.voterId, UNSUBSCRIBE_CONFIRM_PATH);
          const content = shippedEmail({
            projectName: batch.projectName,
            postTitle: batch.post.title,
            ideas: r.ideas,
            postUrl,
            unsubscribeUrl: page,
          });
          messages.push({
            from: deps.from,
            to: r.email,
            headers: unsubscribeHeaders(oneClick),
            ...content,
          });
        }
        const result = await deps.sendBatch(messages, `changelog-notify/${job.id}`);
        if (!result.ok && result.code !== IDEMPOTENCY_KEY_USED) {
          logSendFailure(job.id, result);
          if (result.permanent) throw new PermanentError(result.code);
          throw new Error("email send failed");
        }
        if (result.ok && result.refused) {
          log.warn("changelog.notify.refused", { jobId: job.id, count: result.refused });
        }
        // Refused addresses count as done: they would be refused again.
        await deps.recordNotices(
          tx,
          workspaceId,
          postId,
          taken.map((r) => r.voterId),
        );
      }
      if (stopped) {
        log.info("changelog.notify.over_allowance", { jobId: job.id });
        await deps.stopNotices(tx, workspaceId, postId);
        return;
      }
      if (batch.recipients.length === NOTICE_BATCH) {
        const id = await deps.queueNotice(tx, workspaceId, parsed.data);
        deps.later({ id }, 0);
      }
    },
  };
}

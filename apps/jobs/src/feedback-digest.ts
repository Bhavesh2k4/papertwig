import { PermanentError } from "@papertwig/core";
import { UNSUBSCRIBE_CONFIRM_PATH, unsubscribeUrl } from "@papertwig/core/changelog-notice";
import { STATUS_LABELS } from "@papertwig/core/feedback";
import {
  BoardDigestPayload,
  DIGEST_BATCH,
  DIGEST_IDEAS_NAMED,
  DIGEST_POSTS_NAMED,
} from "@papertwig/core/feedback-digest";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import type { DigestBatch } from "@papertwig/db/feedback-digest";
import type { OutboxHandlers, Tx } from "@papertwig/db/outbox";
import {
  type BatchMessage,
  feedbackDigestEmail,
  IDEMPOTENCY_KEY_USED,
  type SendResult,
  unsubscribeHeaders,
} from "@papertwig/email";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";
import { logSendFailure } from "./send-failure.ts";

export type FeedbackDigestDeps = {
  from: string;
  plan: (tx: Tx, workspaceId: string) => Promise<PlanKey>;
  takeEmail: (tx: Tx, workspaceId: string) => Promise<boolean>;
  /** db takeDigestBatch: locks the board until the job's transaction ends. */
  digestBatch: (
    tx: Tx,
    workspaceId: string,
    boardId: string,
    week: string,
    limit: number,
  ) => Promise<DigestBatch>;
  advanceDigest: (
    tx: Tx,
    workspaceId: string,
    boardId: string,
    lastVoterId: string,
    sent: number,
  ) => Promise<void>;
  stopDigest: (tx: Tx, workspaceId: string, boardId: string) => Promise<void>;
  /** Writes the next `board.digest` row in `tx`; its id. */
  queueDigest: (tx: Tx, workspaceId: string, payload: BoardDigestPayload) => Promise<string>;
  sendBatch: (
    messages: BatchMessage[],
    idempotencyKey: string,
  ) => Promise<SendResult & { refused?: number }>;
  voterKey: () => Promise<CryptoKey>;
  /** PAGES_URL, read only by these jobs, so a missing value fails them alone. */
  pagesSite: () => PagesSite;
  later: Later;
};

// The board's weekly email (Phase 7 slice 8; DECISIONS 2026-12-22): on paid plans, from the
// month's allowance, once per person per week. Each job sends one batch of up to
// DIGEST_BATCH, moves the board's cursor past them, and queues the next while more are left,
// so a run stays within a Worker's subrequests. With the allowance gone it stops and the
// owner sees it; the rest that week are not sent.
export function feedbackDigestHandlers(
  deps: FeedbackDigestDeps,
): Pick<OutboxHandlers, "board.digest"> {
  return {
    "board.digest": async (job, tx) => {
      const parsed = BoardDigestPayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const { boardId, week } = parsed.data;
      if (!hasFeature(await deps.plan(tx, workspaceId), "feedbackDigest")) return;
      const batch = await deps.digestBatch(tx, workspaceId, boardId, week, DIGEST_BATCH);
      if (batch.state !== "send") return;

      const taken: typeof batch.recipients = [];
      let stopped = false;
      for (const r of batch.recipients) {
        if (!(await deps.takeEmail(tx, workspaceId))) {
          stopped = true;
          break;
        }
        taken.push(r);
      }
      const last = taken.at(-1);
      if (last) {
        const pages = deps.pagesSite();
        const site = `${pages.protocol}//${pagesHost(pages, batch.projectSlug)}`;
        const key = await deps.voterKey();
        const posts = batch.posts.map((p) => ({
          title: p.title,
          url: new URL(`/changelog/${p.slug}`, site).href,
        }));
        const messages: BatchMessage[] = [];
        for (const r of taken) {
          const content = feedbackDigestEmail({
            projectName: batch.projectName,
            posts,
            ideas: r.ideas.map((i) => ({
              title: i.title,
              status: STATUS_LABELS[i.status],
              url: new URL(`/feedback/${i.id}`, site).href,
            })),
            changelogUrl: new URL("/changelog", site).href,
            boardUrl: new URL("/feedback", site).href,
            unsubscribeUrl: await unsubscribeUrl(key, site, r.voterId),
            postsNamed: DIGEST_POSTS_NAMED,
            ideasNamed: DIGEST_IDEAS_NAMED,
          });
          const oneClick = await unsubscribeUrl(key, site, r.voterId, UNSUBSCRIBE_CONFIRM_PATH);
          messages.push({
            from: deps.from,
            to: r.email,
            headers: unsubscribeHeaders(oneClick),
            ...content,
          });
        }
        const result = await deps.sendBatch(messages, `board-digest/${job.id}`);
        if (!result.ok && result.code !== IDEMPOTENCY_KEY_USED) {
          logSendFailure(job.id, result);
          if (result.permanent) throw new PermanentError(result.code);
          throw new Error("email send failed");
        }
        if (result.ok && result.refused) {
          log.warn("board.digest.refused", { jobId: job.id, count: result.refused });
        }
        // Refused addresses count as done: they would be refused again.
        await deps.advanceDigest(tx, workspaceId, boardId, last.voterId, taken.length);
      }
      if (stopped) {
        log.info("board.digest.over_allowance", { jobId: job.id });
        await deps.stopDigest(tx, workspaceId, boardId);
        return;
      }
      if (batch.recipients.length === DIGEST_BATCH) {
        deps.later({ id: await deps.queueDigest(tx, workspaceId, parsed.data) }, 0);
      }
    },
  };
}

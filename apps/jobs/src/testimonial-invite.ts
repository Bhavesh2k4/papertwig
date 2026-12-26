import { PermanentError } from "@papertwig/core";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import {
  INVITES_CHECK,
  inviteLinks,
  TestimonialInvitePayload,
} from "@papertwig/core/testimonial-invite";
import type { OutboxHandlers, Tx } from "@papertwig/db/outbox";
import type { InviteToSend } from "@papertwig/db/testimonial-invite-send";
import {
  type EmailContent,
  IDEMPOTENCY_KEY_USED,
  type SendResult,
  testimonialInviteEmail,
  thankYouSender,
  unsubscribeHeaders,
} from "@papertwig/email";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";
import { logSendFailure } from "./send-failure.ts";

// Invites to leave a testimonial (Phase 10; db testimonial-invite-send.ts). A check run gives
// the queue what is due within the day's limits; each is a job of its own, which reads the
// invite again, so one removed, answered or unsubscribed meanwhile sends nothing. Addresses
// and messages are never logged.

/** Emails one run gives the queue; a full run starts another. */
export const INVITES_RUN = 20;

export async function sendInvites(deps: {
  /** db queueInvites: up to `limit` jobs, within the day's limits. */
  queue: (limit: number) => Promise<string[]>;
  later: Later;
}): Promise<void> {
  const jobIds = await deps.queue(INVITES_RUN);
  for (const id of jobIds) deps.later({ id }, 0);
  if (jobIds.length > 0) log.info("testimonial.invites", { queued: jobIds.length });
  // What is queued isn't due again for a day, so this ends.
  if (jobIds.length === INVITES_RUN) deps.later(INVITES_CHECK, 0);
}

export type TestimonialInviteDeps = {
  from: string;
  send: (
    message: {
      from: string;
      to: string;
      replyTo?: string;
      headers?: Record<string, string>;
    } & EmailContent,
    idempotencyKey: string,
  ) => Promise<SendResult>;
  /** db takeInvite: holds the invite until the job's transaction ends. */
  takeInvite: (tx: Tx, workspaceId: string, id: string) => Promise<InviteToSend | null>;
  inviteSent: (
    tx: Tx,
    workspaceId: string,
    id: string,
    outcome: "sent" | "reminded" | "failed",
  ) => Promise<void>;
  /** Where a reply goes: the workspace's owner. */
  replyAddress: (tx: Tx, workspaceId: string, userId: string | undefined) => Promise<string | null>;
  voterKey: () => Promise<CryptoKey>;
  pagesSite: () => PagesSite;
};

export function testimonialInviteHandlers(
  deps: TestimonialInviteDeps,
): Pick<OutboxHandlers, "testimonial.invite"> {
  return {
    "testimonial.invite": async (job, tx) => {
      const parsed = TestimonialInvitePayload.safeParse(job.data);
      const workspaceId = job.workspaceId;
      if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
      const { inviteId } = parsed.data;
      const invite = await deps.takeInvite(tx, workspaceId, inviteId);
      if (!invite) return;
      const { project, message, reminder } = invite;
      const site = deps.pagesSite();
      const origin = `${site.protocol}//${pagesHost(site, project.slug)}`;
      const links = await inviteLinks(await deps.voterKey(), origin, inviteId);
      const reply = await deps.replyAddress(tx, workspaceId, undefined);
      const result = await deps.send(
        {
          from: thankYouSender(project.name, deps.from),
          to: invite.email,
          ...(reply ? { replyTo: reply } : {}),
          headers: unsubscribeHeaders(links.oneClick),
          ...testimonialInviteEmail({
            project: project.name,
            message,
            reminder,
            url: links.reply,
            unsubscribeUrl: links.stop,
          }),
        },
        `testimonial-invite/${job.id}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED)
        return deps.inviteSent(tx, workspaceId, inviteId, reminder ? "reminded" : "sent");
      logSendFailure(job.id, result);
      if (!result.permanent) throw new Error("email send failed");
      // The owner sees it wasn't delivered, and may remove it and add it again.
      await deps.inviteSent(tx, workspaceId, inviteId, "failed");
    },
  };
}

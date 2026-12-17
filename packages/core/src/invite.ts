import { z } from "zod";
import { PLANS, type PlanKey } from "./plans.ts";
import { NAME_MAX } from "./project-rules.ts";
import { SignInInput } from "./sign-in.ts";

// Invites (Phase 6b slice 3b; owner, 2026-12-17). The owner invites an address; the link
// works once, for 7 days, only for that address. A pending invite takes a seat; a person
// in two of the owner's workspaces takes one. Invite emails don't use the month's emails,
// so they have their own caps: 20 a day per account, and a resend at most hourly.

export const INVITE_DAYS = 7;
export const INVITE_DAILY_EMAILS = 20;
export const INVITE_RESEND_MINUTES = 60;

/** The address typed on Settings › People: lower-cased, like the sign-in form's. */
export const InviteInput = SignInInput;

export const INVITE_ERRORS = {
  self: "That’s you: you’re already in this workspace.",
  member: "That person is already in this workspace.",
  pending: "That address already has an invite. Resend it from the list.",
  daily: `You’ve sent ${INVITE_DAILY_EMAILS} invites today. Try again tomorrow.`,
  resendSoon: `An invite went to that address within the hour. Try again later.`,
  notFound: "That invite no longer exists. Reload the page.",
} as const;

/**
 * People an account may have across its workspaces: the plan's invites plus the extra
 * seats it pays for (Phase 6b slice 4), counted only on a plan that sells them.
 */
export function seatAllowance(plan: PlanKey, extraSeats: number): number {
  const extras = PLANS[plan].extraSeatPrice ? Math.max(0, extraSeats) : 0;
  return PLANS[plan].limits.invites + extras;
}

export function seatsMessage(limit: number, used: number): string {
  if (limit === 0) return "Inviting people needs Starter or Pro.";
  const plural = (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`;
  return `You have ${plural(limit)} across your workspaces, and ${used} ${used === 1 ? "is" : "are"} taken. Remove someone or cancel an invite, or add a seat on the Plan page.`;
}

/** When a new or resent invite stops working. */
export function inviteExpiry(now: Date): Date {
  return new Date(now.getTime() + INVITE_DAYS * 86_400_000);
}

/** Whether a resend is allowed yet: an hour after the last email. */
export function mayResend(sentAt: Date, now: Date): boolean {
  return now.getTime() - sentAt.getTime() >= INVITE_RESEND_MINUTES * 60_000;
}

/** The invite page's address. The token is the secret; only its hash is stored. */
export function inviteLink(origin: string, token: string): string {
  return `${origin}/invite/${token}`;
}

// Payload of `workspace.invite`. Sealed in the row (it holds a live invite link and the
// address). Not counted against the month's emails.
export const InvitePayload = z.object({
  email: z.email(),
  url: z.url(),
  workspaceName: z.string().min(1).max(NAME_MAX),
  inviterName: z.string().min(1).max(320),
});
export type InvitePayload = z.infer<typeof InvitePayload>;

/** Why an invite link cannot be accepted, as the invite page says it. */
export const ACCEPT_ERRORS = {
  gone: "This invite link no longer works. It may have been used, cancelled or replaced, or it expired. Ask for a new one.",
  wrongEmail: "This invite is for a different email address.",
  noRoom:
    "This workspace’s plan has no room for another person right now. Ask the owner to make room.",
} as const;

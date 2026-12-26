import { z } from "zod";
import { readSignedId, signId } from "./signed-id.ts";

// Invites to leave a testimonial (Phase 10; paid plans): the owner pastes customers' addresses,
// each gets one email with a link of their own to the project's testimonial page, and one
// reminder if they don't reply. The link proves the inbox is theirs, so "Verified purchase"
// asks them for no code. They go out a few a day, because our email plan is shared by every
// customer and by the sign-in links.

/** Emails a workspace's invites send in 24 hours, reminders included. */
export const INVITES_A_DAY = 20;
/** Invites that may wait to be sent, for one project; also the most in one paste. */
export const INVITES_WAITING_MAX = 200;
/** One reminder, this long after the first email; none once it is far too late for one. */
export const REMIND_AFTER_DAYS = 5;
export const REMIND_UNTIL_DAYS = 30;
export const INVITE_MESSAGE_MAX = 1_000;
/** The dashboard lists this many a page. */
export const INVITES_PAGE = 50;

/** The queue message that has the jobs Worker send what is due: hourly, and after an add. */
export const INVITES_CHECK = { task: "invites.check" } as const;

/** Payload of the `testimonial.invite` job: everything else is read when it runs. */
export const TestimonialInvitePayload = z.object({ inviteId: z.uuid() });
export type TestimonialInvitePayload = z.infer<typeof TestimonialInvitePayload>;

export const INVITE_STATES = [
  "waiting",
  "sent",
  "reminded",
  "replied",
  "unsubscribed",
  "failed",
] as const;
export type InviteState = (typeof INVITE_STATES)[number];

/** Which invites are listed: all, those sent without a reply, or those replied to. */
export const INVITE_SHOWS = ["all", "quiet", "replied"] as const;
export type InviteShow = (typeof INVITE_SHOWS)[number];

export const INVITES_ERRORS = {
  invalid: "That could not be read. Reload the page and try again.",
  none: "Paste at least one email address.",
  tooMany: `Add up to ${INVITES_WAITING_MAX} at a time.`,
  waiting: `Up to ${INVITES_WAITING_MAX} invites can wait at once. Add more when some have gone out.`,
  message: `Write a message, up to ${INVITE_MESSAGE_MAX} characters.`,
  links: "Leave links out: the email has a button that opens your page.",
  permission: "Tick the box to confirm they are your customers.",
  plan: "Inviting customers is on the paid plans.",
  notFound: "That project no longer exists. Reload the page.",
  gone: "That invite is no longer there. Reload the page.",
} as const;

/** The message to start from. */
export function inviteMessage(project: string): string {
  return `Hi,\n\nThank you for using ${project}. Would you leave us a testimonial? A sentence or two is plenty.\n\nThank you!`;
}

const Email = z.email().max(320);

/**
 * The addresses in pasted text, lower case and once each, however they are separated: a list,
 * a column, or "Ada <ada@example.com>, …" from an email's To line. `bad`: what has an @ but is
 * no address, as typed.
 */
export function parseInviteEmails(text: string): { emails: string[]; bad: string[] } {
  const emails = new Set<string>();
  const bad = new Set<string>();
  for (const part of text.split(/[\s,;<>"()[\]|]+/)) {
    if (!part.includes("@")) continue;
    const email = part.replace(/^mailto:/i, "").replace(/\.+$/, "");
    const read = Email.safeParse(email.toLowerCase());
    if (read.success) emails.add(read.data);
    else bad.add(part);
  }
  return { emails: [...emails], bad: [...bad] };
}

const badEmails = (bad: readonly string[]) =>
  `Not an email address: ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? ` and ${bad.length - 3} more` : ""}.`;

/** What the dashboard sends. The addresses come out read; any that isn't one refuses them all. */
export const InviteCustomersInput = z.object({
  projectId: z.uuid(INVITES_ERRORS.notFound),
  emails: z
    .string(INVITES_ERRORS.none)
    .max(100_000, INVITES_ERRORS.tooMany)
    .transform((text, ctx) => {
      const { emails, bad } = parseInviteEmails(text);
      const message =
        bad.length > 0
          ? badEmails(bad)
          : emails.length === 0
            ? INVITES_ERRORS.none
            : emails.length > INVITES_WAITING_MAX
              ? INVITES_ERRORS.tooMany
              : null;
      if (message) ctx.addIssue({ code: "custom", message });
      return emails;
    }),
  message: z
    .string(INVITES_ERRORS.message)
    .trim()
    .transform((text) => text.replaceAll("\r\n", "\n"))
    .pipe(
      z
        .string()
        .min(1, INVITES_ERRORS.message)
        .max(INVITE_MESSAGE_MAX, INVITES_ERRORS.message)
        // The email comes from our address, so its only links are ours.
        .refine((text) => !/https?:\/\/|\bwww\./i.test(text), INVITES_ERRORS.links),
    ),
  permission: z.literal("yes", INVITES_ERRORS.permission),
});
export type InviteProblems = Partial<Record<"emails" | "message" | "permission", string>>;

export type InvitesAdded = { added: number; known: number; unsubscribed: number };

/** "9 invites added. 2 were invited before. 1 unsubscribed, so they get nothing." */
export function invitesAddedMessage({ added, known, unsubscribed }: InvitesAdded): string {
  const parts = [`${added || "No"} ${added === 1 ? "invite" : "invites"} added.`];
  if (known > 0) parts.push(`${known} ${known === 1 ? "was" : "were"} invited before.`);
  if (unsubscribed > 0) parts.push(`${unsubscribed} unsubscribed, so they get nothing.`);
  return parts.join(" ");
}

/** The page a personal link opens, and where its unsubscribe page is and posts to. */
const PAGE_PATH = "/testimonial";
export const INVITE_STOP_PATH = "/testimonial/unsubscribe";
export const INVITE_STOP_CONFIRM_PATH = "/testimonial/unsubscribe/confirm";

/** What a link in an invite's email is for; each is signed apart. */
const PURPOSES = { reply: "testimonial-invite", stop: "testimonial-invite-stop" } as const;
type Purpose = keyof typeof PURPOSES;

/** An invite's three links on `site`, the project's pages origin. */
export async function inviteLinks(
  key: CryptoKey,
  site: string,
  id: string,
): Promise<{ reply: string; stop: string; oneClick: string }> {
  const link = async (path: string, purpose: Purpose) => {
    const url = new URL(path, site);
    url.searchParams.set("i", id);
    url.searchParams.set("t", await signId(key, PURPOSES[purpose], id));
    return url.href;
  };
  return {
    reply: await link(PAGE_PATH, "reply"),
    stop: await link(INVITE_STOP_PATH, "stop"),
    oneClick: await link(INVITE_STOP_CONFIRM_PATH, "stop"),
  };
}

/** The invite a link names, when we signed it for this purpose; null otherwise. */
export function readInviteLink(
  key: CryptoKey,
  purpose: Purpose,
  id: unknown,
  token: unknown,
): Promise<string | null> {
  return readSignedId(key, PURPOSES[purpose], id, token);
}

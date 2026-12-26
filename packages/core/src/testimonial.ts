import { z } from "zod";
import { sniffFile } from "./file-sniff.ts";
import { stripImageMetadata } from "./image-metadata.ts";
import { type Video, videoField } from "./testimonial-video.ts";

// Dandelion Testimonials (Phase 8; ARCHITECTURE.md, Testimonials). Slice 1: the collection
// form on the project's pages host at `/testimonial`, open once the owner switches it on.
// A visitor gives a rating, their words, name, optional role and avatar, and must agree to
// it being published. It waits as `pending`; only approved ones with consent are ever
// public (slice 3). Slice 2: the owner adds one by hand or imports a CSV
// (testimonial-import.ts), ticking that they have the person's permission to publish.

/** The paths testimonials take on a project's site, so no form can have them as its slug. */
export const TESTIMONIAL_PATHS = ["testimonial", "testimonials"] as const;

export const TESTIMONIAL_TEXT_MAX = 2000;
export const TESTIMONIAL_NAME_MAX = 80;
export const TESTIMONIAL_ROLE_MAX = 100;
/** PRODUCT.md: an avatar is a PNG, JPEG or WebP of up to 1 MB. */
export const AVATAR_MAX_BYTES = 2 ** 20;
/** The whole multipart body: the avatar and the few text fields around it. */
export const SUBMIT_TESTIMONIAL_BODY_BYTES = AVATAR_MAX_BYTES + 32 * 1024;

/** `pending` waits for the owner (slice 3) and is never public. */
export const TESTIMONIAL_STATUSES = ["pending", "approved", "rejected"] as const;
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number];
/**
 * What a row may hold: those, or `over_quota`, a visitor's sent past the plan's testimonials
 * and kept hidden until there is room (Phase 9 slice 5). It is counted, never listed.
 */
export const STORED_TESTIMONIAL_STATUSES = [...TESTIMONIAL_STATUSES, "over_quota"] as const;

export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type AvatarType = (typeof AVATAR_TYPES)[number];

/**
 * Where a testimonial came from: the collection form (the person's own consent box), the
 * dashboard by hand or by CSV import (the owner's permission tick, by `consent_by`), or a
 * Pitcher Forms response whose Testimonial permission was ticked (slice 5b; the person's),
 * or a social post the owner added by hand (slice 6; the owner's tick, and no rating).
 */
export const TESTIMONIAL_SOURCES = ["form", "manual", "import", "response", "social"] as const;
export type TestimonialSource = (typeof TESTIMONIAL_SOURCES)[number];

export const TESTIMONIAL_ERRORS = {
  rating: "Choose a rating from 1 to 5 stars.",
  text: `Write a few words, up to ${TESTIMONIAL_TEXT_MAX} characters.`,
  name: `Enter your name, up to ${TESTIMONIAL_NAME_MAX} characters.`,
  role: `Keep your role to ${TESTIMONIAL_ROLE_MAX} characters.`,
  video: "Paste a YouTube or Loom link to your video, or leave it empty.",
  email: "Enter the email you paid with, or leave it empty.",
  emailCode: "Confirm this email with the code we send you, or leave it empty.",
  consent: "Tick the box to agree to your testimonial being published.",
  avatarType: "Your photo must be a PNG, JPEG or WebP image.",
  avatarSize: "Your photo can be up to 1 MB.",
  badRequest: "Your testimonial could not be read. Please reload the page and try again.",
  closed: "This page isn't taking testimonials right now.",
  tooMany: "Too many at once. Please wait a minute and try again.",
  human: "We could not check that you are human. Please try again.",
  failed: "Your testimonial could not be saved. Please try again.",
} as const;

/** The same checks with the owner as reader: they add someone else's words (slice 2). */
export const ADD_TESTIMONIAL_ERRORS = {
  rating: "Choose a rating from 1 to 5 stars.",
  text: `Enter their words, up to ${TESTIMONIAL_TEXT_MAX} characters.`,
  name: `Enter their name, up to ${TESTIMONIAL_NAME_MAX} characters.`,
  role: `Keep their role to ${TESTIMONIAL_ROLE_MAX} characters.`,
  video: "Paste a YouTube or Loom link to their video, or leave it empty.",
  permission: "Tick the box to confirm you have their permission to publish it.",
  avatarType: "The photo must be a PNG, JPEG or WebP image.",
  avatarSize: "The photo can be up to 1 MB.",
  badRequest: "That could not be read. Reload the page and try again.",
  notFound: "That project no longer exists. Reload the page.",
  locked: "This project is locked on your plan, so it can't take testimonials.",
} as const;

const text = (max: number, message: string) => z.string().trim().max(max, message);

type FieldErrors = Record<"rating" | "text" | "name" | "role", string>;

/** Rating, words, name and role: the same rules wherever a testimonial comes from. */
export const testimonialShape = (errors: FieldErrors) => ({
  rating: z.coerce
    .number(errors.rating)
    .int(errors.rating)
    .min(1, errors.rating)
    .max(5, errors.rating),
  text: text(TESTIMONIAL_TEXT_MAX, errors.text).min(1, errors.text),
  name: text(TESTIMONIAL_NAME_MAX, errors.name).min(1, errors.name),
  role: text(TESTIMONIAL_ROLE_MAX, errors.role).default(""),
});

/** What any testimonial holds: a role of "" is none. */
export type TestimonialContent = { rating: number; text: string; name: string; role: string };

/** A testimonial with its optional video (slice 8): the form's and the owner's add. */
export type TestimonialWithVideo = TestimonialContent & { video?: Video | null };

/** The text fields a visitor sends to `POST /testimonial/submit` (multipart form data). */
export const SubmitTestimonialFields = z.object({
  ...testimonialShape(TESTIMONIAL_ERRORS),
  /** Slice 8: an optional YouTube or Loom link (testimonial-video.ts). */
  video: videoField(TESTIMONIAL_ERRORS.video),
  /** The email they paid with (Phase 10; purchase.ts), lower case; "" is none. */
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(320, TESTIMONIAL_ERRORS.email)
    .pipe(z.union([z.literal(""), z.email()], TESTIMONIAL_ERRORS.email))
    .default(""),
  /** The code that proved it is theirs (email-code.ts); an unconfirmed one sends "". */
  emailId: z.union([z.literal(""), z.uuid()], TESTIMONIAL_ERRORS.emailCode).default(""),
  /** An invited customer's link (testimonial-invite.ts): the invite's id and its signature. */
  invite: z.string().max(64).optional(),
  inviteToken: z.string().max(128).optional(),
  /** The consent box; an unticked checkbox sends nothing. */
  consent: z.literal("yes", TESTIMONIAL_ERRORS.consent),
  /** Made once per page load, so a retry of the same testimonial is stored once. */
  submitKey: z.uuid(TESTIMONIAL_ERRORS.badRequest),
  /** Turnstile's token; missing fails the check. Tokens are at most 2048 characters. */
  turnstileToken: z.string().max(2048).optional(),
  /** The honeypot: an input people never see. Anything in it and nothing is stored. */
  website: z.string().max(1000).optional(),
});
export type SubmitTestimonialFields = z.infer<typeof SubmitTestimonialFields>;

export type TestimonialProblems = Partial<Record<keyof SubmitTestimonialFields | "avatar", string>>;
export type SubmitTestimonialResponse =
  | { ok: true }
  | { ok: false; message: string; problems?: TestimonialProblems };

/** The first message for each field, for the form to show beside it. */
export function testimonialProblems(issues: readonly Issue[]): TestimonialProblems {
  return firstProblems(SubmitTestimonialFields.shape, issues);
}

type Issue = { path: readonly PropertyKey[]; message: string };

/** The first issue's message for each field of `shape`. */
export function firstProblems<K extends string>(
  shape: Record<K, unknown>,
  issues: readonly Issue[],
): Partial<Record<K, string>> {
  const problems: Partial<Record<K, string>> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && field in shape) problems[field as K] ??= issue.message;
  }
  return problems;
}

/** At most this many listed at once (the MCP server), and changed by one action. */
export const LISTED_TESTIMONIALS = 100;
/** The dashboard shows this many cards a page. */
export const TESTIMONIALS_PAGE = 24;

/**
 * The approval queue (slice 3): approve or reject (either way, never back to waiting) or
 * delete, for one testimonial or those selected in a tab. Deleting is the owner's.
 */
export const TESTIMONIAL_ACTIONS = ["approve", "reject", "delete"] as const;
export type TestimonialAction = (typeof TESTIMONIAL_ACTIONS)[number];

export const DECISION_ERRORS = {
  invalid: "Choose at least one testimonial.",
  notFound: "Those testimonials are no longer there. Reload the page.",
} as const;

export const TestimonialsDecision = z.object({
  projectId: z.uuid(DECISION_ERRORS.notFound),
  action: z.enum(TESTIMONIAL_ACTIONS, DECISION_ERRORS.invalid),
  ids: z
    .array(z.uuid(DECISION_ERRORS.notFound))
    .min(1, DECISION_ERRORS.invalid)
    .max(LISTED_TESTIMONIALS, DECISION_ERRORS.invalid),
});
export type TestimonialsDecision = z.infer<typeof TestimonialsDecision>;

const DONE = { approve: "Approved", reject: "Rejected", delete: "Deleted" } as const;

/** "Approved 3 testimonials." */
export function decisionMessage(action: TestimonialAction, n: number): string {
  return `${DONE[action]} ${n.toLocaleString("en-US")} ${n === 1 ? "testimonial" : "testimonials"}.`;
}

/** The owner's permission tick (dashboard add and import); unticked sends nothing. */
export const permissionTick = z.literal("yes", ADD_TESTIMONIAL_ERRORS.permission);

/** The text fields of the dashboard's "Add testimonial" (multipart, with an optional photo). */
export const AddTestimonialFields = z.object({
  ...testimonialShape(ADD_TESTIMONIAL_ERRORS),
  video: videoField(ADD_TESTIMONIAL_ERRORS.video),
  permission: permissionTick,
  /** Made once per add, so a retry is stored once. */
  submitKey: z.uuid(ADD_TESTIMONIAL_ERRORS.badRequest),
});
export type AddTestimonialFields = z.infer<typeof AddTestimonialFields>;

export type AddTestimonialProblems = Partial<Record<keyof AddTestimonialFields | "avatar", string>>;
export type AddTestimonialResponse =
  | { ok: true }
  | { ok: false; message: string; problems?: AddTestimonialProblems };

/** The first message for each field of the dashboard's add. */
export function addTestimonialProblems(issues: readonly Issue[]): AddTestimonialProblems {
  return firstProblems(AddTestimonialFields.shape, issues);
}

/** The plan's testimonials are used up: says how many still fit, for an import. */
export function testimonialsFullMessage(limit: number, room: number): string {
  const total = `Your plan holds ${limit.toLocaleString("en-US")} testimonials`;
  if (room <= 0) return `${total} and they are all used. Upgrade to add more.`;
  return `${total}: there is room for ${room.toLocaleString("en-US")} more. Upgrade to add more, or import fewer.`;
}

export type Avatar = { bytes: Uint8Array; contentType: (typeof AVATAR_TYPES)[number] };

/**
 * The avatar to store: its type decided by its bytes (never the name or the browser's
 * type), up to AVATAR_MAX_BYTES, and with its metadata removed (image-metadata.ts).
 */
export function prepareAvatar(bytes: Uint8Array):
  | { ok: true; avatar: Avatar }
  /** `problem` names the check, for a message to the owner (ADD_TESTIMONIAL_ERRORS). */
  | { ok: false; problem: "avatarSize" | "avatarType"; message: string } {
  const refuse = (problem: "avatarSize" | "avatarType") =>
    ({ ok: false, problem, message: TESTIMONIAL_ERRORS[problem] }) as const;
  if (bytes.byteLength > AVATAR_MAX_BYTES) return refuse("avatarSize");
  const sniffed = sniffFile(bytes)?.mime;
  const contentType = AVATAR_TYPES.find((t) => t === sniffed);
  if (!contentType) return refuse("avatarType");
  const stripped = stripImageMetadata(bytes, contentType);
  if (!stripped) return refuse("avatarType");
  return { ok: true, avatar: { bytes: stripped, contentType } };
}

/** The name up to TESTIMONIAL_NAME_MAX, without cutting an emoji in half. */
export function shortName(name: string): string {
  let short = "";
  for (const letter of name) {
    if (short.length + letter.length > TESTIMONIAL_NAME_MAX) break;
    short += letter;
  }
  return short;
}

/** The initials shown when there is no avatar: up to two, from the first and last words. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return "?";
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const letter = (w: string) => Array.from(w)[0]?.toLocaleUpperCase() ?? "";
  return letter(first) + (last ? letter(last) : "");
}

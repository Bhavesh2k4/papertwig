import { z } from "zod";
import { sniffFile } from "./file-sniff.ts";
import { stripImageMetadata } from "./image-metadata.ts";

// Dandelion Testimonials (Phase 8; ARCHITECTURE.md, Testimonials). Slice 1: the collection
// form on the project's pages host at `/testimonial`, open once the owner switches it on.
// A visitor gives a rating, their words, name, optional role and avatar, and must agree to
// it being published. It waits as `pending`; only approved ones with consent are ever
// public (slice 3).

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

export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const TESTIMONIAL_ERRORS = {
  rating: "Choose a rating from 1 to 5 stars.",
  text: `Write a few words, up to ${TESTIMONIAL_TEXT_MAX} characters.`,
  name: `Enter your name, up to ${TESTIMONIAL_NAME_MAX} characters.`,
  role: `Keep your role to ${TESTIMONIAL_ROLE_MAX} characters.`,
  consent: "Tick the box to agree to your testimonial being published.",
  avatarType: "Your photo must be a PNG, JPEG or WebP image.",
  avatarSize: "Your photo can be up to 1 MB.",
  badRequest: "Your testimonial could not be read. Please reload the page and try again.",
  closed: "This page isn't taking testimonials right now.",
  tooMany: "Too many at once. Please wait a minute and try again.",
  human: "We could not check that you are human. Please try again.",
  failed: "Your testimonial could not be saved. Please try again.",
} as const;

const text = (max: number, message: string) => z.string().trim().max(max, message);

/** The text fields a visitor sends to `POST /testimonial/submit` (multipart form data). */
export const SubmitTestimonialFields = z.object({
  rating: z.coerce
    .number(TESTIMONIAL_ERRORS.rating)
    .int(TESTIMONIAL_ERRORS.rating)
    .min(1, TESTIMONIAL_ERRORS.rating)
    .max(5, TESTIMONIAL_ERRORS.rating),
  text: text(TESTIMONIAL_TEXT_MAX, TESTIMONIAL_ERRORS.text).min(1, TESTIMONIAL_ERRORS.text),
  name: text(TESTIMONIAL_NAME_MAX, TESTIMONIAL_ERRORS.name).min(1, TESTIMONIAL_ERRORS.name),
  role: text(TESTIMONIAL_ROLE_MAX, TESTIMONIAL_ERRORS.role).default(""),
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
export function testimonialProblems(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): TestimonialProblems {
  const problems: TestimonialProblems = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && field in SubmitTestimonialFields.shape) {
      problems[field as keyof SubmitTestimonialFields] ??= issue.message;
    }
  }
  return problems;
}

export type Avatar = { bytes: Uint8Array; contentType: (typeof AVATAR_TYPES)[number] };

/**
 * The avatar to store: its type decided by its bytes (never the name or the browser's
 * type), up to AVATAR_MAX_BYTES, and with its metadata removed (image-metadata.ts).
 */
export function prepareAvatar(
  bytes: Uint8Array,
): { ok: true; avatar: Avatar } | { ok: false; message: string } {
  if (bytes.byteLength > AVATAR_MAX_BYTES)
    return { ok: false, message: TESTIMONIAL_ERRORS.avatarSize };
  const sniffed = sniffFile(bytes)?.mime;
  const contentType = AVATAR_TYPES.find((t) => t === sniffed);
  if (!contentType) return { ok: false, message: TESTIMONIAL_ERRORS.avatarType };
  const stripped = stripImageMetadata(bytes, contentType);
  if (!stripped) return { ok: false, message: TESTIMONIAL_ERRORS.avatarType };
  return { ok: true, avatar: { bytes: stripped, contentType } };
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

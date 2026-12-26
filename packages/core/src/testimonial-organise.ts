import { z } from "zod";
import {
  DECISION_ERRORS,
  LISTED_TESTIMONIALS,
  TESTIMONIAL_STATUSES,
  type TestimonialStatus,
} from "./testimonial.ts";

// Organising Dandelion Testimonials (Phase 8 slice 4): the owner's tags, search, and the
// filters by rating and tag. Tags are the owner's own (members' too), never shown on a
// wall; slice 7 uses them to choose which testimonials a wall shows.

/** At most this many tags on one testimonial (also a database check). */
export const TAGS_MAX = 10;
export const TAG_MAX_LENGTH = 30;
/** The search box takes this many characters; more are cut. */
export const SEARCH_MAX = 100;
/** The filter and the tag dialogs offer the project's most used tags, this many. */
export const LISTED_TAGS = 100;

export const TAG_ERRORS = {
  empty: "Type a tag.",
  tooLong: `A tag has at most ${TAG_MAX_LENGTH} characters.`,
  characters: "Tags use letters, numbers, spaces and hyphens only.",
  tooMany: `A testimonial has at most ${TAGS_MAX} tags.`,
} as const;

// Letters (with their accents) and numbers, with spaces or hyphens between them.
const TAG_PATTERN = /^[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N} -]*[\p{L}\p{M}\p{N}])?$/u;

/** One way to write each tag: " Pricing  Page " is "pricing page". */
export function cleanTag(raw: string): string {
  return raw.toLowerCase().normalize("NFC").trim().replace(/\s+/g, " ");
}

/** A tag, cleaned, then checked. */
export const testimonialTag = z
  .string()
  .overwrite(cleanTag)
  .min(1, TAG_ERRORS.empty)
  .max(TAG_MAX_LENGTH, TAG_ERRORS.tooLong)
  .regex(TAG_PATTERN, TAG_ERRORS.characters);

/** "Pricing, pricing , launch," is ["pricing", "launch"]: commas between, blanks and repeats dropped. */
export function splitTags(raw: string): string[] {
  return [...new Set(raw.split(",").map(cleanTag))].filter((t) => t !== "");
}

const ids = z
  .array(z.uuid(DECISION_ERRORS.notFound))
  .min(1, DECISION_ERRORS.invalid)
  .max(LISTED_TESTIMONIALS, DECISION_ERRORS.invalid);

/** One testimonial's tags, typed with commas between; an empty box removes them all. */
export const TestimonialTagsEdit = z.object({
  projectId: z.uuid(DECISION_ERRORS.notFound),
  id: z.uuid(DECISION_ERRORS.notFound),
  tags: z
    .string()
    .max(2000, TAG_ERRORS.tooMany)
    .transform(splitTags)
    .pipe(z.array(testimonialTag).max(TAGS_MAX, TAG_ERRORS.tooMany)),
});
export type TestimonialTagsEdit = z.infer<typeof TestimonialTagsEdit>;

/** One tag added to the testimonials selected. */
export const AddTestimonialTag = z.object({
  projectId: z.uuid(DECISION_ERRORS.notFound),
  tag: testimonialTag,
  ids,
});
export type AddTestimonialTag = z.infer<typeof AddTestimonialTag>;

/** "Added “pricing” to 4 testimonials. 1 already has 10 tags." */
export function addTagMessage(tag: string, tagged: number, full: number): string {
  const many = (n: number) =>
    `${n.toLocaleString("en-US")} ${n === 1 ? "testimonial" : "testimonials"}`;
  const fullNote =
    full === 0
      ? ""
      : ` ${full.toLocaleString("en-US")} already ${full === 1 ? "has" : "have"} ${TAGS_MAX} tags.`;
  if (tagged > 0) return `Added “${tag}” to ${many(tagged)}.${fullNote}`;
  if (full > 0) return `No tag added:${fullNote}`;
  return `They already have “${tag}”.`;
}

/** The list's tab, filters and page, from the address (`?show=&q=&rating=&tag=&as=&page=`). */
export type TestimonialFilters = {
  show: TestimonialStatus;
  /** Matches the words, the name or the role; "" for none. */
  q: string;
  /** This many stars and up. */
  rating?: number | undefined;
  tag?: string | undefined;
  /** Rows instead of cards. */
  as?: "list" | undefined;
  /** From 2; the first page is left out. */
  page?: number | undefined;
};

const FiltersShape = z.object({
  show: z.enum(TESTIMONIAL_STATUSES).catch("pending"),
  q: z
    .string()
    .catch("")
    .transform((q) => q.trim().slice(0, SEARCH_MAX)),
  rating: z.coerce.number().int().min(1).max(5).optional().catch(undefined),
  tag: testimonialTag.optional().catch(undefined),
  as: z.literal("list").optional().catch(undefined),
  page: z.coerce.number().int().min(2).max(100_000).optional().catch(undefined),
});

type Query = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const blank = (v: string | undefined) => (v === "" ? undefined : v);

/** A value that is not understood is left out, never an error. */
export function parseTestimonialFilters(query: Query): TestimonialFilters {
  return FiltersShape.parse({
    show: first(query.show),
    q: first(query.q),
    rating: blank(first(query.rating)),
    tag: blank(first(query.tag)),
    as: first(query.as),
    page: blank(first(query.page)),
  });
}

/** Search, rating or tag is set (the tab, the look and the page are not filters). */
export function isFiltered(f: TestimonialFilters): boolean {
  return f.q !== "" || f.rating !== undefined || f.tag !== undefined;
}

/** The page's address for these filters, leaving out what is not set. */
export function testimonialsHref(base: string, f: TestimonialFilters): string {
  const params = new URLSearchParams();
  if (f.show !== "pending") params.set("show", f.show);
  if (f.q !== "") params.set("q", f.q);
  if (f.rating !== undefined) params.set("rating", String(f.rating));
  if (f.tag !== undefined) params.set("tag", f.tag);
  if (f.as !== undefined) params.set("as", f.as);
  if (f.page !== undefined) params.set("page", String(f.page));
  const query = params.toString();
  return query === "" ? base : `${base}?${query}`;
}

/**
 * The address already says exactly these filters, each once and cleaned. The search form
 * also sends the fields left empty (`?q=&rating=&tag=pricing`): the page redirects those
 * to the clean address.
 */
export function isCleanQuery(query: Query, f: TestimonialFilters): boolean {
  const asked = new URLSearchParams();
  for (const k of ["show", "q", "rating", "tag", "as", "page"] as const) {
    const v = query[k];
    if (Array.isArray(v)) return false;
    if (v !== undefined) asked.set(k, v);
  }
  const text = asked.toString();
  return (text === "" ? "" : `?${text}`) === testimonialsHref("", f);
}

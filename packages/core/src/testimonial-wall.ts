import { z } from "zod";
import { embedSiteSource } from "./embed-sites.ts";
import { THEME_PRESETS } from "./form-look.ts";
import type { FormTheme } from "./form-theme.ts";
import { NAME_MAX, SLUG_PATTERN } from "./project-rules.ts";
import type { AvatarType } from "./testimonial.ts";
import { splitTags, TAGS_MAX, testimonialTag } from "./testimonial-organise.ts";
import type { SocialPlatform } from "./testimonial-post.ts";
import type { Video } from "./testimonial-video.ts";

// Walls and widgets (Phase 8 slice 7): a project's approved testimonials shown publicly, at
// `<project>.papertwig.link/testimonials/<wall>` and in an iframe on the owner's own site
// (`/embed/testimonials/<wall>`). A project has up to WALLS_PER_PROJECT walls, each with
// its own layout, look, allowed sites and choice of testimonials: all approved ones, by
// filter (any of some tags, a minimum rating, or both) or by hand. Newest first. A wall is
// read from its KV copy, rebuilt by the jobs Worker whenever what it shows may change.

export const WALL_LAYOUTS = ["masonry", "carousel", "single"] as const;
export type WallLayout = (typeof WALL_LAYOUTS)[number];
export const WALL_PICKS = ["all", "filter", "hand"] as const;
export type WallPick = (typeof WALL_PICKS)[number];

export const LAYOUT_NAMES: Record<WallLayout, string> = {
  masonry: "Wall",
  carousel: "Carousel",
  single: "Single testimonial",
};

/** On every plan (owner, 2026-12-23), like the tag limit; counted under the project's lock. */
export const WALLS_PER_PROJECT = 20;
/** A wall picked by hand holds at most this many (also a database check). */
export const WALL_PICKED_MAX = 100;
/** A wall shows the newest this many of its choice; a single wall shows the first. */
export const WALL_CARDS_MAX = 100;
/** At most this many allowed sites for a wall's embed. */
export const WALL_SITES_MAX = 20;
export const WALL_SLUG_MAX = 40;

/** The form themes a wall can take (form-look.ts): its first four, which are colours and a font. */
export const WALL_PRESETS = THEME_PRESETS.slice(0, 4);

/** "plain" is the site's own look. */
export const WALL_THEMES = ["plain", ...WALL_PRESETS.map((p) => p.key)] as const;

/** The form theme a wall's look stands for; undefined for the plain look. */
export function wallTheme(key: string): FormTheme | undefined {
  return WALL_PRESETS.find((p) => p.key === key)?.look;
}

export const WALL_ERRORS = {
  name: "Give the wall a name.",
  nameLong: `A name has at most ${NAME_MAX} characters.`,
  slug: "Use lower-case letters, numbers and single hyphens, like customers or home-page.",
  slugLong: `An address has at most ${WALL_SLUG_MAX} characters.`,
  slugTaken: "Another wall has this address. Choose another.",
  layout: "Choose a layout.",
  pick: "Choose which testimonials it shows.",
  theme: "Choose a look.",
  filter: "Choose a tag or a minimum rating, or show all approved testimonials.",
  hand: "Tick at least one testimonial, or show all approved testimonials.",
  handMax: `A wall picked by hand holds at most ${WALL_PICKED_MAX} testimonials.`,
  tags: `Choose at most ${TAGS_MAX} tags.`,
  sites: "Enter a site like example.com or *.example.com on each line, without a path.",
  sitesMax: `List at most ${WALL_SITES_MAX} sites.`,
  full: `A project has at most ${WALLS_PER_PROJECT} walls. Delete one to add another.`,
  notFound: "That wall or project no longer exists. Reload the page.",
} as const;

const minRating = z
  .union([z.literal(""), z.enum(["1", "2", "3", "4", "5"])])
  .transform((v) => (v === "" ? null : Number(v)));

const sites = z
  .string()
  .max(10_000, WALL_ERRORS.sitesMax)
  .transform((raw) => [
    ...new Set(
      raw
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter((s) => s !== ""),
    ),
  ])
  .pipe(z.array(z.string()).max(WALL_SITES_MAX, WALL_ERRORS.sitesMax))
  .transform((entries, ctx) => {
    const sources = entries.map(embedSiteSource);
    if (sources.some((s) => s === null)) {
      ctx.addIssue({ code: "custom", message: WALL_ERRORS.sites });
      return z.NEVER;
    }
    return [...new Set(sources.filter((s) => s !== null))];
  });

/** A wall's settings, from the dashboard's form (tags typed with commas, a site a line). */
export const WallInput = z
  .object({
    name: z.string().trim().min(1, WALL_ERRORS.name).max(NAME_MAX, WALL_ERRORS.nameLong),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, WALL_ERRORS.slug)
      .max(WALL_SLUG_MAX, WALL_ERRORS.slugLong)
      .regex(SLUG_PATTERN, WALL_ERRORS.slug),
    layout: z.enum(WALL_LAYOUTS, WALL_ERRORS.layout),
    pick: z.enum(WALL_PICKS, WALL_ERRORS.pick),
    tags: z
      .string()
      .max(2000, WALL_ERRORS.tags)
      .transform(splitTags)
      .pipe(z.array(testimonialTag).max(TAGS_MAX, WALL_ERRORS.tags)),
    minRating,
    picked: z.array(z.uuid(WALL_ERRORS.hand)).max(WALL_PICKED_MAX, WALL_ERRORS.handMax),
    theme: z.enum(WALL_THEMES, WALL_ERRORS.theme),
    sites,
  })
  .superRefine((w, ctx) => {
    if (w.pick === "filter" && w.tags.length === 0 && w.minRating === null) {
      ctx.addIssue({ code: "custom", path: ["tags"], message: WALL_ERRORS.filter });
    }
    if (w.pick === "hand" && w.picked.length === 0) {
      ctx.addIssue({ code: "custom", path: ["picked"], message: WALL_ERRORS.hand });
    }
  });
export type WallInput = z.infer<typeof WallInput>;
export type WallField = keyof z.input<typeof WallInput>;

/** The first problem with each field, for the form. */
export function wallProblems(
  issues: readonly { path: PropertyKey[]; message: string }[],
): Partial<Record<WallField, string>> {
  const out: Partial<Record<WallField, string>> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === "string" && key in WallInput.shape) out[key as WallField] ??= issue.message;
  }
  return out;
}

/** One testimonial as a wall shows it: nothing private (no email, tags or consent). */
export type WallCard = {
  id: string;
  text: string;
  /** Null for a social post. */
  rating: number | null;
  name: string;
  role: string | null;
  handle: string | null;
  /**
   * The photo's type (found from its bytes), or null for initials. Served from the pages
   * Worker's `/files/testimonial/<wall>/<id>` while the card is on this copy.
   */
  avatar: AvatarType | null;
  post: { platform: SocialPlatform; url: string; postedOn: string } | null;
  /** Slice 8: a YouTube or Loom video. */
  video: Video | null;
};

/**
 * A wall's public copy (KV `wall/<project>/<wall>`). `locked`: the project is past the
 * plan's projects, so the wall shows nothing. `sites` are its embed's allowed sites (CSP
 * sources; empty is any site), read by the pages Worker's proxy. Version 2 (the exit
 * gate) adds the ids the pages Worker needs without the database: a card's photo is
 * served from the copy (`w/<workspace>/t/<project>/<id>` in R2), and a view is counted
 * for the wall and its workspace. A copy of another version reads as missing.
 */
export type WallSnapshot = {
  v: 2;
  wallId: string;
  workspaceId: string;
  projectId: string;
  state: "open" | "locked";
  projectName: string;
  name: string;
  layout: WallLayout;
  theme: string;
  badge: boolean;
  sites: string[];
  cards: WallCard[];
};

/** Who may frame a wall's embed: any site when none are listed (core embed-sites.ts). */
export function wallAncestors(snapshot: Pick<WallSnapshot, "sites" | "state">): string {
  if (snapshot.state !== "open") return "'none'";
  return snapshot.sites.length === 0 ? "*" : snapshot.sites.join(" ");
}

/** The address of a wall on its project's pages host, and of its embed. */
export function wallPath(slug: string, embed = false): string {
  return `${embed ? "/embed" : ""}/testimonials/${slug}`;
}

/** A card's photo, served only while the card is on that wall (pages lib/files.ts). */
export function wallPhotoPath(wallSlug: string, testimonialId: string): string {
  return `/files/testimonial/${wallSlug}/${testimonialId}`;
}

/** The loader snippet for a wall (the widget's `data-papertwig-wall`). */
export function wallSnippet(origin: string, slug: string): string {
  return `<div data-papertwig-wall="${slug}"></div>\n<script src="${origin}/w.js" async></script>`;
}

/**
 * Review markup for search engines (schema.org JSON-LD) on the hosted wall: a Product named
 * after the project, with each rated testimonial shown as a Review and their average.
 * Social posts have no rating, so they are left out; null when none is rated. Rich
 * results are never guaranteed (owner, 2026-12-23; DECISIONS).
 */
export function wallReviews(projectName: string, cards: readonly WallCard[]): object | null {
  const rated = cards.filter((c): c is WallCard & { rating: number } => c.rating !== null);
  if (rated.length === 0) return null;
  const average = rated.reduce((sum, c) => sum + c.rating, 0) / rated.length;
  const scale = { bestRating: 5, worstRating: 1 };
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: projectName,
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: Math.round(average * 10) / 10,
      reviewCount: rated.length,
      ...scale,
    },
    review: rated.map((c) => ({
      "@type": "Review",
      author: { "@type": "Person", name: c.name },
      reviewBody: c.text,
      reviewRating: { "@type": "Rating", ratingValue: c.rating, ...scale },
    })),
  };
}

/** JSON for a `<script type="application/ld+json">`: `<` escaped, so nothing ends it early. */
export function jsonLd(data: object): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

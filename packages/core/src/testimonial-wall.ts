import { z } from "zod";
import { relativeLuminance } from "./contrast.ts";
import { embedSiteSource } from "./embed-sites.ts";
import { THEME_PRESETS } from "./form-look.ts";
import { type FormTheme, themeColours } from "./form-theme.ts";
import { NAME_MAX, SLUG_PATTERN, suggestProjectSlug } from "./project-rules.ts";
import type { AvatarType } from "./testimonial.ts";
import { TAGS_MAX, testimonialTag } from "./testimonial-organise.ts";
import type { SocialPlatform } from "./testimonial-post.ts";
import type { Video } from "./testimonial-video.ts";

// Walls and widgets (Phase 8 slice 7): a project's approved testimonials shown publicly, at
// `<project>.papertwig.link/testimonials/<wall>` and in an iframe on the owner's own site
// (`/embed/testimonials/<wall>`). A project has up to WALLS_PER_PROJECT walls, each with
// its own layout, look, allowed sites and choice of testimonials: all approved ones, by
// filter (any of some tags, a minimum rating, or both) or by hand. Newest first. A wall is
// read from its KV copy, rebuilt by the jobs Worker whenever what it shows may change.

export const WALL_LAYOUTS = ["masonry", "carousel", "rows", "spotlight", "list", "single"] as const;
export type WallLayout = (typeof WALL_LAYOUTS)[number];
export const WALL_PICKS = ["all", "filter", "hand"] as const;
export type WallPick = (typeof WALL_PICKS)[number];

export const LAYOUT_NAMES: Record<WallLayout, string> = {
  masonry: "Wall",
  carousel: "Carousel",
  rows: "Rows",
  spotlight: "Spotlight",
  list: "List",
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

/** A wall's looks: the forms' themes, and "plain", the site's own (also a database check). */
export const WALL_THEMES = ["plain", ...THEME_PRESETS.map((p) => p.key)] as const;

/** The form theme a wall's look stands for; undefined for the plain look. */
export function wallTheme(key: string): FormTheme | undefined {
  return THEME_PRESETS.find((p) => p.key === key)?.look;
}

/** Whether a wall's look has light words on dark paper: the platforms' cards come in the two. */
export function wallIsDark(key: string): boolean {
  const words = themeColours(wallTheme(key))?.foreground;
  return words !== undefined && relativeLuminance(words) > 0.5;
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
  filter: "Choose a tag or a number of stars. Until then the wall stays as it was.",
  hand: "Tick at least one. Until then the wall stays as it was.",
  handMax: `A wall picked by hand holds at most ${WALL_PICKED_MAX} testimonials.`,
  tags: `Choose at most ${TAGS_MAX} tags.`,
  sites: "Enter a site like example.com or *.example.com on each line, without a path.",
  sitesMax: `List at most ${WALL_SITES_MAX} sites.`,
  full: `A project has at most ${WALLS_PER_PROJECT} walls. Delete one to add another.`,
  notFound: "That wall or project no longer exists. Reload the page.",
} as const;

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

const settings = z.object({
  name: z.string().trim().min(1, WALL_ERRORS.name).max(NAME_MAX, WALL_ERRORS.nameLong),
  layout: z.enum(WALL_LAYOUTS, WALL_ERRORS.layout),
  pick: z.enum(WALL_PICKS, WALL_ERRORS.pick),
  tags: z.array(testimonialTag).max(TAGS_MAX, WALL_ERRORS.tags),
  minRating: z.int().min(1).max(5).nullable(),
  picked: z.array(z.uuid(WALL_ERRORS.hand)).max(WALL_PICKED_MAX, WALL_ERRORS.handMax),
  theme: z.enum(WALL_THEMES, WALL_ERRORS.theme),
  sites,
});

/** A wall's settings as its editor sends them, all but its address (sites: one a line). */
export const WallSettings = settings.superRefine((w, ctx) => {
  if (w.pick === "filter" && w.tags.length === 0 && w.minRating === null) {
    ctx.addIssue({ code: "custom", path: ["tags"], message: WALL_ERRORS.filter });
  }
  if (w.pick === "hand" && w.picked.length === 0) {
    ctx.addIssue({ code: "custom", path: ["picked"], message: WALL_ERRORS.hand });
  }
});
export type WallSettings = z.infer<typeof WallSettings>;
/** The same while it is being edited. */
export type WallDraft = z.input<typeof WallSettings>;
export type WallInput = WallSettings & { slug: string };

export const WallSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, WALL_ERRORS.slug)
  .max(WALL_SLUG_MAX, WALL_ERRORS.slugLong)
  .regex(SLUG_PATTERN, WALL_ERRORS.slug);

/** What stops a draft from being saved: the first problem with each setting. */
export function wallProblems(draft: WallDraft): Partial<Record<keyof WallDraft, string>> {
  const out: Partial<Record<keyof WallDraft, string>> = {};
  for (const issue of WallSettings.safeParse(draft).error?.issues ?? []) {
    const key = issue.path[0];
    if (typeof key === "string" && key in settings.shape) {
      out[key as keyof WallDraft] ??= issue.message;
    }
  }
  return out;
}

/** A new wall: every approved testimonial, plain, at an address made from its name. */
export function newWall(name: string, taken: readonly string[]): WallInput {
  const base = suggestProjectSlug(name).slice(0, WALL_SLUG_MAX).replace(/-+$/, "") || "wall";
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) {
    const end = `-${n}`;
    slug = `${base.slice(0, WALL_SLUG_MAX - end.length).replace(/-+$/, "")}${end}`;
  }
  return {
    name,
    slug,
    layout: "masonry",
    pick: "all",
    tags: [],
    minRating: null,
    picked: [],
    theme: "plain",
    sites: [],
  };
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
  /**
   * `verified`: read from the platform and checked daily; `cardHeight`: LinkedIn's own card,
   * as its owner set it. Copies from before have neither.
   */
  post: {
    platform: SocialPlatform;
    url: string;
    postedOn: string;
    verified: boolean;
    cardHeight?: number | null;
  } | null;
  /** Slice 8: a YouTube or Loom video. */
  video: Video | null;
  /** They paid, by the project's payment provider (purchase.ts). Copies from before lack it. */
  purchased?: boolean;
  /** They proved their email address is theirs; the address itself is never here. As above. */
  emailProved?: boolean;
};

/** An approved testimonial as the wall's editor has it, to draw the wall before it is saved. */
export type WallChoice = WallCard & { tags: string[] };

/**
 * The cards a wall shows of these, newest first: the same choice as the public copy's, which
 * the database makes (db wall-build.ts wallCards).
 */
export function wallShows<T extends WallChoice>(
  wall: Pick<WallSettings, "layout" | "pick" | "tags" | "minRating" | "picked">,
  choices: readonly T[],
): T[] {
  const { pick, tags, minRating, picked } = wall;
  const shown = choices.filter((c) => {
    if (pick === "hand") return picked.includes(c.id);
    if (pick === "all") return true;
    return (
      (tags.length === 0 || c.tags.some((t) => tags.includes(t))) &&
      (minRating === null || (c.rating !== null && c.rating >= minRating))
    );
  });
  return shown.slice(0, wall.layout === "single" ? 1 : WALL_CARDS_MAX);
}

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

/** Its cards' photos, by testimonial id, each served only while on that wall (pages lib/files.ts). */
export function wallPhotosPath(wallSlug: string): string {
  return `/files/testimonial/${wallSlug}`;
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

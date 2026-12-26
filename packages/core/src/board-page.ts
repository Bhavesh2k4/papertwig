import { z } from "zod";
import { buttonColours, HEX_COLOUR, readableOnWhite, THEME_DEFAULTS } from "./form-theme.ts";
import { hasFeature, type PlanKey } from "./plans.ts";
import type { AvatarType } from "./testimonial.ts";

// What an owner can add around the feedback board (Phase 10; owner, 2026-12-26): a logo, a
// colour, links at the top, banners and a footer. Every one is optional; a board with none
// looks as it always has. Words are plain text and links are web or email addresses only:
// there is no way to put code on a page, as every customer shares the pages domain. The logo
// and banners are paid features: a page that has them on Free keeps them, but the public copy
// leaves them out (shownBoardPage), so a downgrade hides them and an upgrade brings them back.

export const BANNER_PLACES = ["top", "side", "bottom"] as const;
export type BannerPlace = (typeof BANNER_PLACES)[number];

/** How many of each, and characters. */
export const BOARD_PAGE_LIMITS = {
  links: 4,
  banners: 3,
  linkName: 24,
  url: 300,
  title: 60,
  words: 160,
  button: 24,
  footer: 120,
  /** Pictures kept at once, some not used yet by the page as saved. */
  files: 12,
} as const;
const L = BOARD_PAGE_LIMITS;

const line = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);
const needed = (max: number, message: string) => line(max).min(1, message);

/** What was typed as an address: `https://` is added, and an email becomes `mailto:`; or null. */
export function linkOf(typed: string): string | null {
  const text = typed.trim();
  const email = text.replace(/^mailto:/i, "");
  if (z.email().safeParse(email).success) return `mailto:${email}`;
  const url = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  return z.httpUrl().safeParse(url).success ? url : null;
}

const Address = z
  .string()
  .max(L.url, `Use ${L.url} characters or fewer.`)
  .transform((typed, ctx) => {
    const url = linkOf(typed);
    if (url !== null) return url;
    ctx.addIssue({ code: "custom", message: "Enter an address, such as papertwig.com/pricing." });
    return z.NEVER;
  });

const PageLink = z.object({ name: needed(L.linkName, "Enter a name."), url: Address });
export type PageLink = z.infer<typeof PageLink>;

const Banner = z.object({
  place: z.enum(BANNER_PLACES),
  /** Its picture's id, or null for none. */
  image: z.uuid().nullable(),
  title: needed(L.title, "Enter a title."),
  words: line(L.words),
  /** Where it goes, or empty for nowhere, and the words that say so. */
  url: z.literal("").or(Address),
  button: line(L.button),
});
export type Banner = z.infer<typeof Banner>;

const BoardPageInput = z.object({
  logo: z.uuid().nullable(),
  colour: z.string().regex(HEX_COLOUR).nullable(),
  links: z.array(PageLink).max(L.links),
  banners: z.array(Banner).max(L.banners),
  footer: z.object({ words: line(L.footer), links: z.array(PageLink).max(L.links) }).nullable(),
});
export type BoardPage = z.infer<typeof BoardPageInput>;

/** What the dashboard sends to save. */
export const SaveBoardPage = z.object({ projectId: z.uuid(), page: BoardPageInput });

/** What the database holds: the page, and the type of each picture kept for it. */
export type StoredBoardPage = BoardPage & { files: Record<string, AvatarType> };

export const NO_BLOCKS: BoardPage = {
  logo: null,
  colour: null,
  links: [],
  banners: [],
  footer: null,
};

export function boardPageOf(stored: StoredBoardPage | null): BoardPage {
  if (!stored) return NO_BLOCKS;
  const { files: _, ...page } = stored;
  return page;
}

const picturesOf = (page: BoardPage): string[] =>
  [page.logo, ...page.banners.map((b) => b.image)].filter((id) => id !== null);

/**
 * The page to store, with only the pictures it uses, and the ids it no longer needs. A picture
 * not kept for this board is left off, whatever was sent.
 */
export function keptBoardPage(
  page: BoardPage,
  files: StoredBoardPage["files"],
): { stored: StoredBoardPage; unused: string[] } {
  const own = (id: string | null) => (id !== null && Object.hasOwn(files, id) ? id : null);
  const kept: BoardPage = {
    ...page,
    logo: own(page.logo),
    banners: page.banners.map((b) => ({ ...b, image: own(b.image) })),
  };
  const used = new Set(picturesOf(kept));
  return {
    stored: {
      ...kept,
      files: Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id))),
    },
    unused: Object.keys(files).filter((id) => !used.has(id)),
  };
}

/** Whether the plan lets this page be saved: a page may keep or lose paid blocks, not gain any. */
export function mayUseBlocks(page: BoardPage, before: BoardPage, plan: PlanKey): boolean {
  const logo = page.logo === null || page.logo === before.logo || hasFeature(plan, "logo");
  return logo && (page.banners.length <= before.banners.length || hasFeature(plan, "banners"));
}

/** What visitors get on this plan; undefined when that is nothing. */
export function shownBoardPage(
  stored: StoredBoardPage | null,
  plan: PlanKey,
): BoardPage | undefined {
  const page = boardPageOf(stored);
  const shown: BoardPage = {
    ...page,
    logo: hasFeature(plan, "logo") ? page.logo : null,
    banners: hasFeature(plan, "banners") ? page.banners : [],
  };
  const any =
    shown.logo || shown.colour || shown.footer || shown.links.length + shown.banners.length > 0;
  return any ? shown : undefined;
}

/** The page as the board's public copy holds it (core feedback.ts BoardSnapshot). */
const ShownLink = z.object({ name: z.string(), url: z.string() });
export const ShownBoardPage = z.object({
  logo: z.string().nullable(),
  colour: z.string().nullable(),
  links: z.array(ShownLink),
  banners: z.array(
    z.object({
      place: z.enum(BANNER_PLACES),
      image: z.string().nullable(),
      title: z.string(),
      words: z.string(),
      url: z.string(),
      button: z.string(),
    }),
  ),
  footer: z.object({ words: z.string(), links: z.array(ShownLink) }).nullable(),
});

/**
 * The owner's colour as a button's fill, moved until the text on it is easy to read, and as
 * the open tab's line and a banner's link, moved until those are.
 */
export function boardColours(colour: string): { fill: string; text: string; ink: string } {
  const button = buttonColours(colour, [THEME_DEFAULTS.background]);
  return { ...button, ink: readableOnWhite(colour) };
}

export const BOARD_PAGE_ERRORS = {
  invalid: "That could not be saved. Reload the page.",
  notFound: "That board no longer exists. Reload the page.",
  logoType: "A picture must be a PNG, JPEG or WebP image.",
  logoSize: "A picture can be up to 1 MB.",
  logoPlan: "A logo and banners are on the paid plans.",
} as const;

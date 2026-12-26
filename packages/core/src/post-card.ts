import type { SocialPlatform } from "./testimonial-post.ts";

// A platform's own card for a post (Phase 10; owner, 2026-12-26), shown on a wall in a sealed
// frame: X, Threads, Reddit and LinkedIn. Product Hunt's cards show another review than the
// link's, and only the start of a comment, so its posts keep our card, as Bluesky's do
// (DECISIONS). No zod here: a wall's page loads this in the visitor's browser.

export type PostCard = {
  src: string;
  /** Who may tell us the card's height. */
  origin: string;
  /** The card's height in CSS, `cqw` being its width; null when its frame tells us. */
  height: string | null;
  /** The card's own corners, in px, when its page shows behind them. */
  corners?: number;
};

type Post = { platform: SocialPlatform; url: string; cardHeight?: number | null | undefined };

const X_POST =
  /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:i|i\/web|[A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{1,20})(?:\/(?:photo|video)\/\d{1,2})?$/;
const THREADS_POST =
  /^https:\/\/(?:www\.)?threads\.(?:net|com)\/(?:@[A-Za-z0-9._]{1,60}\/post|t)\/([A-Za-z0-9_-]{5,40})(?:\/media)?$/;
/** A post, or one comment on it. Reddit's `/s/` share links don't say which post they are. */
const REDDIT_POST =
  /^https:\/\/(?:www\.|old\.)?reddit\.com(\/(?:r|user)\/[A-Za-z0-9_-]{1,40}\/comments\/[a-z0-9]{1,12}(?:\/[^/?#]{1,200}(?:\/[a-z0-9]{1,12})?)?)$/;
const LINKEDIN_POST =
  /^https:\/\/(?:www\.)?linkedin\.com\/(?:posts\/[^/]{1,300}-|feed\/update\/urn(?::|%3A)li(?::|%3A))(activity|share|ugcPost)(?:-|:|%3A)(\d{10,25})(?:-[A-Za-z0-9_-]{1,12})?$/i;

/** The post's id in a link kept by core `postLink`; null for a profile or anything else. */
export const xPostId = (url: string): string | null => X_POST.exec(url)?.[1] ?? null;

/** What LinkedIn calls the post in a link of either kind; null for a profile or a page. */
function linkedInUrn(url: string): string | null {
  const [, kind, id] = LINKEDIN_POST.exec(url) ?? [];
  if (!kind || !id) return null;
  return `urn:li:${kind.toLowerCase() === "ugcpost" ? "ugcPost" : kind.toLowerCase()}:${id}`;
}

export const X_FRAME_ORIGIN = "https://platform.twitter.com";
const THREADS_ORIGIN = "https://www.threads.com";
const REDDIT_ORIGIN = "https://embed.reddit.com";
const LINKEDIN_ORIGIN = "https://www.linkedin.com";

/**
 * The platform's card for a post, or null when ours is shown. LinkedIn's has one look; the
 * others come light or dark.
 */
export function postCard({ platform, url, cardHeight }: Post, dark: boolean): PostCard | null {
  const theme = dark ? "dark" : "light";
  const card = (origin: string, path: string, params: Record<string, string>): PostCard => ({
    src: `${origin}${path}?${new URLSearchParams(params)}`,
    origin,
    height: null,
  });
  if (platform === "x") {
    const id = xPostId(url);
    // `dnt` asks X not to use the visit for ads or recommendations.
    const params = { id: id ?? "", theme, dnt: "true", hideThread: "true", lang: "en" };
    return id ? card(X_FRAME_ORIGIN, "/embed/Tweet.html", params) : null;
  }
  if (platform === "threads") {
    const code = THREADS_POST.exec(url)?.[1];
    // Its page is white behind the card, which would show at the corners on a dark wall.
    return code ? { ...card(THREADS_ORIGIN, `/t/${code}/embed/`, { theme }), corners: 12 } : null;
  }
  if (platform === "reddit") {
    const path = REDDIT_POST.exec(url)?.[1];
    // A comment comes alone, without its replies.
    const params = { embed: "true", ref_source: "embed", ref: "share", theme, depth: "1" };
    return path ? card(REDDIT_ORIGIN, `${path}/`, { ...params, showmore: "false" }) : null;
  }
  if (platform === "linkedin" && cardHeight) {
    const urn = linkedInUrn(url);
    // Its words folded, so that only the picture changes the height with the card's width.
    const height = linkedInHeight(cardHeight);
    return urn
      ? { ...card(LINKEDIN_ORIGIN, `/embed/feed/update/${urn}`, { collapsed: "1" }), height }
      : null;
  }
  return null;
}

/** Whether a LinkedIn link is a post its card can show. */
export const hasLinkedInCard = (url: string): boolean => linkedInUrn(url) !== null;

/** LinkedIn's card, `LINKEDIN_CARD.width` wide, as its owner set it. */
export const LINKEDIN_CARD = { width: 347, words: 242, min: 180, max: 900 } as const;
/** Its name, one line of words and its buttons. */
const LINKEDIN_SHORT = 200;

/** Folded words are as tall at any width; what is over is the picture, which grows with it. */
function linkedInHeight(at: number): string {
  if (at <= LINKEDIN_CARD.words) return `${at}px`;
  const picture = ((at - LINKEDIN_SHORT) / LINKEDIN_CARD.width) * 100;
  return `calc(${LINKEDIN_SHORT}px + ${picture.toFixed(2)}cqw)`;
}

/** A longer card scrolls inside its frame: one post must not be most of a wall. */
export const CARD_HEIGHT_MAX = 1000;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The card's height in a message from its frame; null for its other messages. */
export function cardHeight(message: unknown): number | null {
  const height = threadsHeight(message) ?? redditHeight(message) ?? xHeight(message);
  return typeof height === "number" && Number.isFinite(height) && height > 0
    ? Math.min(Math.ceil(height), CARD_HEIGHT_MAX)
    : null;
}

const threadsHeight = (message: unknown) => (typeof message === "number" ? message : null);

function redditHeight(message: unknown): unknown {
  if (typeof message !== "string" || !message.includes("resize.embed")) return null;
  try {
    const said: unknown = JSON.parse(message);
    return isObject(said) && said.type === "resize.embed" ? said.data : null;
  } catch {
    return null;
  }
}

function xHeight(message: unknown): unknown {
  const said = isObject(message) ? message["twttr.embed"] : null;
  if (!isObject(said) || said.method !== "twttr.private.resize") return null;
  const first: unknown = Array.isArray(said.params) ? said.params[0] : null;
  return isObject(first) ? first.height : null;
}

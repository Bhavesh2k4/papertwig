// X's own card for a post (Phase 10; owner, 2026-12-26), shown on a wall in a sealed frame.
// X lets a site show a post only this way or through its paid API (DECISIONS). No zod here:
// a wall's page loads this in the visitor's browser.

const POST =
  /^https:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:i|i\/web|[A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{1,20})(?:\/(?:photo|video)\/\d{1,2})?$/;

/** The post's id in a link kept by core `postLink`; null for a profile or anything else. */
export const xPostId = (url: string): string | null => POST.exec(url)?.[1] ?? null;

export const X_FRAME_ORIGIN = "https://platform.twitter.com";

/** X's card for the post: `dnt` asks X not to use the visit for ads or recommendations. */
export function xFrameUrl(id: string, dark: boolean): string {
  const params = new URLSearchParams({
    id,
    theme: dark ? "dark" : "light",
    dnt: "true",
    hideThread: "true",
    lang: "en",
  });
  return `${X_FRAME_ORIGIN}/embed/Tweet.html?${params}`;
}

const HEIGHT_MAX = 5000;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** The card's height in a message from X's frame; null for its other messages. */
export function xFrameHeight(message: unknown): number | null {
  const said = isObject(message) ? message["twttr.embed"] : null;
  if (!isObject(said) || said.method !== "twttr.private.resize") return null;
  const first: unknown = Array.isArray(said.params) ? said.params[0] : null;
  const height = isObject(first) ? first.height : null;
  return typeof height === "number" && height > 0 && height <= HEIGHT_MAX
    ? Math.ceil(height)
    : null;
}

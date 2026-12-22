import type { BoardSnapshot } from "./feedback.ts";

// The feedback launcher (Phase 7 slice 9; DECISIONS 2026-12-22): a "What's new" button the
// embed loader (apps/widget) puts on a customer's site, with a dot for posts the visitor
// hasn't seen, and a read-only drawer (`/embed/feedback` on the pages host) with the latest
// posts and top ideas. Every action in it opens the board in a new tab. No Zod, so client
// code may import it.

/** The drawer's path on the project's pages host: `feedback` is never a form's slug. */
export const LAUNCHER_PATH = "/embed/feedback";

/** Posts and ideas the drawer shows. */
export const LAUNCHER_POSTS = 5;
const LAUNCHER_IDEAS = 5;

/** Characters of a post's text the drawer shows. */
const EXCERPT_MAX = 160;

// Blocks end in a space, so "<p>One</p><p>Two</p>" reads "One Two"; inline tags just go.
const BLOCK_TAG = /<\/?(?:p|h[1-6]|li|ul|ol|blockquote|pre|br|hr|div|table|tr|td|th)\b[^>]*>/gi;

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** An entity's character: the common names, and any number (`&#38;`, `&#x26;`). */
function entity(match: string, name: string): string {
  if (Object.hasOwn(NAMED, name)) return NAMED[name] ?? match;
  const hex = name.startsWith("#x") || name.startsWith("#X");
  const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
  return name.startsWith("#") && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
}

/**
 * A post's opening words as plain text, from its rendered (allow-listed) HTML: tags dropped,
 * entities read back, cut at a word with "…". Shown as text, never as HTML.
 */
export function postExcerpt(html: string, max = EXCERPT_MAX): string {
  const text = html
    .replace(BLOCK_TAG, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-z]+);/g, entity)
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?-]+$/, "")}…`;
}

type Idea = Pick<BoardSnapshot["ideas"][number], "status" | "votes" | "createdAt" | "id">;

/** The drawer's ideas: open, planned and in progress, most votes first, then newest. */
export function launcherIdeas<T extends Idea>(ideas: readonly T[]): T[] {
  return ideas
    .filter((i) => i.status === "open" || i.status === "planned" || i.status === "in_progress")
    .sort(
      (a, b) =>
        b.votes - a.votes || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    )
    .slice(0, LAUNCHER_IDEAS);
}

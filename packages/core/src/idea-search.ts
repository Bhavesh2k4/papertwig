import MiniSearch, { type SearchResult } from "minisearch";

// Finding ideas on a feedback board (Phase 7 slice 2), in the visitor's browser over the
// ideas already on the page, and in the dashboard's approval queue: never a database
// query per key press. MiniSearch matches whole words, the start of a word ("integ" finds
// "Integrations") and small typos ("zappier" finds "Zapier").

export type SearchableIdea = { id: string; title: string; details: string };

/** Words too common to say two ideas are alike. */
const STOP_WORDS = new Set(
  "a an and are as at be but by can could do for from have i if in into is it its me my no not of on or our please should so that the their them this to us was we were what when where which will with would you your add allow make want need get let".split(
    " ",
  ),
);

function processTerm(term: string): string | null {
  const t = term.toLowerCase();
  return t.length < 2 || STOP_WORDS.has(t) ? null : t;
}

/** An index of the ideas' titles and details, built once per list. */
export function ideaIndex(ideas: readonly SearchableIdea[]): MiniSearch<SearchableIdea> {
  const index = new MiniSearch<SearchableIdea>({ fields: ["title", "details"], processTerm });
  index.addAll(ideas);
  return index;
}

const loose = { prefix: true, fuzzy: 0.2 } as const;

/**
 * The search box: ids of the ideas that match every word typed (a word's start or a small
 * typo counts), best first, titles weighing more than details. Empty for a blank query.
 */
export function searchIdeas(index: MiniSearch<SearchableIdea>, query: string): string[] {
  if (query.trim() === "") return [];
  return index
    .search(query, { ...loose, combineWith: "AND", boost: { title: 2 } })
    .map((r) => String(r.id));
}

/**
 * Ideas like a title being written, or waiting for approval (owner, 2026-12-18: titles
 * only): at most `limit`, best first, each sharing at least half of the title's
 * meaningful words. Nothing until the title has one meaningful word of 3 letters or more.
 */
export function similarIdeas(
  index: MiniSearch<SearchableIdea>,
  title: string,
  options: { limit?: number; exclude?: string } = {},
): string[] {
  const words = new Set(
    title
      .split(/[^\p{L}\p{N}]+/u)
      .map(processTerm)
      .filter((w): w is string => w !== null),
  );
  if (![...words].some((w) => w.length >= 3)) return [];
  const enough = (r: SearchResult) => new Set(r.queryTerms).size * 2 >= words.size;
  return index
    .search([...words].join(" "), { ...loose, fields: ["title"], combineWith: "OR" })
    .filter((r) => r.id !== options.exclude && enough(r))
    .slice(0, options.limit ?? 3)
    .map((r) => String(r.id));
}

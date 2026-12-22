// The ILIKE pattern for a search box's text (no queries here). Postgres's default escape
// character is the backslash, so `%`, `_` and `\` typed in the box match only themselves.

/** `%text%`, with `%`, `_` and the escape itself matching only themselves. */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

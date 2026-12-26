// The dashboard's help with a changelog post's Markdown (Phase 10): the format buttons above
// the text, and the first words a post shows in the list.

export type Mark = "heading" | "bold" | "italic" | "list" | "link" | "image";

export type Edit = {
  /** The stretch of text to replace, and what with. */
  from: number;
  to: number;
  insert: string;
  /** What is selected afterwards. */
  select: [number, number];
};

const AROUND = { bold: "**", italic: "_" } as const;
const BEFORE_LINE = { heading: "## ", list: "- " } as const;
const ADDRESS = "https://";

/** What a format button does to the selected text. Pressed again, it takes its mark off. */
export function markEdit(text: string, start: number, end: number, mark: Mark): Edit {
  const picked = text.slice(start, end);
  if (mark === "bold" || mark === "italic") {
    const m = AROUND[mark];
    if (text.slice(0, start).endsWith(m) && text.slice(end).startsWith(m)) {
      const from = start - m.length;
      return { from, to: end + m.length, insert: picked, select: [from, end - m.length] };
    }
    const at = start + m.length;
    return { from: start, to: end, insert: m + picked + m, select: [at, at + picked.length] };
  }
  if (mark === "link" || mark === "image") {
    const open = mark === "image" ? "![" : "[";
    const insert = `${open}${picked}](${ADDRESS})`;
    const words = start + open.length;
    const address = words + picked.length + 2;
    // With words picked the address is next to type; without, the words are.
    const select: [number, number] = picked ? [address, address + ADDRESS.length] : [words, words];
    return { from: start, to: end, insert, select };
  }
  const m = BEFORE_LINE[mark];
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end);
  const to = lineEnd === -1 ? text.length : lineEnd;
  const lines = text.slice(from, to).split("\n");
  const off = lines.every((l) => l.startsWith(m));
  const insert = lines.map((l) => (off ? l.slice(m.length) : m + l)).join("\n");
  const last = from + insert.length;
  return { from, to, insert, select: [lines.length > 1 ? from : last, last] };
}

/** The post's words on one line, without its headings and Markdown, for a list's row. */
export function plainWords(markdown: string): string {
  return markdown
    .replace(/^[ \t]*#{1,6}[ \t].*$/gm, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[ \t]*(?:>|[-*+]|\d+\.)[ \t]+/gm, "")
    .replace(/\*\*|__|~~|`+/g, "")
    .replace(/(^|\W)[*_](\S(?:.*?\S)?)[*_](?=\W|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

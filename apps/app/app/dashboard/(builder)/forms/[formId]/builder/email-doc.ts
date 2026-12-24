// The thank-you email's text between the draft (lines of runs, core form-access.ts) and the
// editor's own document. A token such as {{form}} is a chip in the editor.

import { EMAIL_TOKEN, type EmailRun } from "@papertwig/core/form-access";

type Mark = { type: string; attrs?: Record<string, unknown> };
export type Node = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Mark[];
  content?: Node[];
};

/** `label` names a chip by its id: "form", "answers" or "q:<question id>". */
export function toDoc(lines: readonly EmailRun[][], label: (id: string) => string): Node {
  return {
    type: "doc",
    content: lines.map((line) => {
      const content = line.flatMap((run) => runNodes(run, label));
      return content.length > 0 ? { type: "paragraph", content } : { type: "paragraph" };
    }),
  };
}

function runNodes({ text, bold, italic, link }: EmailRun, label: (id: string) => string): Node[] {
  const marks: Mark[] = [];
  if (bold) marks.push({ type: "bold" });
  if (italic) marks.push({ type: "italic" });
  if (link) marks.push({ type: "link", attrs: { href: link } });
  const look = marks.length > 0 ? { marks } : {};
  return text
    .split(EMAIL_TOKEN)
    .filter((part) => part !== "")
    .map((part) => {
      if (!EMAIL_TOKEN.test(part)) return { type: "text", text: part, ...look };
      const id = part.slice(2, -2);
      return { type: "mention", attrs: { id, label: label(id) }, ...look };
    });
}

/** Neighbours with the same look become one run; empty lines at the end go. */
export function fromDoc(doc: Node): EmailRun[][] {
  const lines = (doc.content ?? []).map((p) => {
    const runs: EmailRun[] = [];
    for (const node of p.content ?? []) {
      const text = node.type === "mention" ? `{{${node.attrs?.id}}}` : plain(node.text ?? "");
      if (text === "") continue;
      const run: EmailRun = { text, ...lookOf(node.marks ?? []) };
      const last = runs.at(-1);
      if (last && last.bold === run.bold && last.italic === run.italic && last.link === run.link) {
        last.text += text;
      } else runs.push(run);
    }
    return runs;
  });
  while (lines.at(-1)?.length === 0) lines.pop();
  return lines;
}

function lookOf(marks: Mark[]): Omit<EmailRun, "text"> {
  const has = (type: string) => marks.some((m) => m.type === type);
  const href = marks.find((m) => m.type === "link")?.attrs?.href;
  return {
    ...(has("bold") ? { bold: true as const } : {}),
    ...(has("italic") ? { italic: true as const } : {}),
    ...(typeof href === "string" && secureLink(href) ? { link: href } : {}),
  };
}

// Pasted tabs and control characters: the draft takes none.
function plain(text: string): string {
  return text.replace(/\t/g, " ").replace(/\p{Cc}/gu, "");
}

/** What was typed as an https address, or null: "acme.com/help" gains its https://. */
export function secureLink(typed: string): string | null {
  const text = typed.trim();
  const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(full)) return null;
  const { protocol, hostname, href } = new URL(full);
  return protocol === "https:" && /\.[^.]{2,}$/.test(hostname) && href.length <= 2_000
    ? href
    : null;
}

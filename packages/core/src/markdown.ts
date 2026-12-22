import rehypeSanitize, { type Options as SanitizeSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

// Markdown to safe HTML (Phase 7 slice 6; ARCHITECTURE.md, Security checklist: "sanitise
// rendered markdown; no raw HTML"). For changelog posts: built once when the changelog's KV
// copy is built, and for the dashboard's preview, never in a visitor's browser.
//
// - Raw HTML in the Markdown is dropped (remark-rehype without allowDangerousHtml), then an
//   allow-list sanitizer keeps only what Markdown makes: no script, style, iframe, form or
//   event attribute, links only to http, https and mailto, images only from https.
// - Headings move down a level (# is h2, ###### stays h6): the page's own h1 is the title.
// - Links get rel="nofollow noopener noreferrer"; images load lazily.

const SCHEMA: SanitizeSchema = {
  tagNames: [
    "a",
    "blockquote",
    "br",
    "code",
    "del",
    "em",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "hr",
    "img",
    "input",
    "li",
    "ol",
    "p",
    "pre",
    "strong",
    "table",
    "tbody",
    "td",
    "th",
    "thead",
    "tr",
    "ul",
  ],
  attributes: {
    a: ["href", "title"],
    img: ["src", "alt", "title"],
    code: [["className", /^language-[\w-]+$/]],
    input: [["type", "checkbox"], ["disabled", true], "checked"],
    li: [["className", "task-list-item"]],
    ul: [["className", "contains-task-list"]],
    ol: ["start", ["className", "contains-task-list"]],
    td: ["align"],
    th: ["align"],
  },
  required: { input: { type: "checkbox", disabled: true } },
  protocols: { href: ["http", "https", "mailto"], src: ["https"] },
  ancestors: {
    tbody: ["table"],
    td: ["table"],
    th: ["table"],
    thead: ["table"],
    tr: ["table"],
  },
  strip: ["script", "style"],
  clobberPrefix: "user-content-",
  clobber: ["id", "name"],
};

const HEADINGS: Record<string, string> = {
  h1: "h2",
  h2: "h3",
  h3: "h4",
  h4: "h5",
  h5: "h6",
  h6: "h6",
};

/** The part of a hast node this file reads and changes. */
type HtmlNode = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HtmlNode[];
  value?: string;
};

/**
 * Headings down a level, safe links, lazy images; on the sanitized tree. An image whose
 * address the sanitizer dropped (not https) becomes its description as text.
 */
function settle() {
  const walk = (nodes: HtmlNode[]) => {
    for (const [i, node] of nodes.entries()) {
      if (node.type !== "element" || !node.tagName) continue;
      if (node.tagName === "img" && typeof node.properties?.src !== "string") {
        const alt = node.properties?.alt;
        nodes[i] = { type: "text", value: typeof alt === "string" ? alt : "" };
        continue;
      }
      const lower = HEADINGS[node.tagName];
      if (lower) node.tagName = lower;
      node.properties ??= {};
      if (node.tagName === "a") node.properties.rel = ["nofollow", "noopener", "noreferrer"];
      if (node.tagName === "img") node.properties.loading = "lazy";
      walk(node.children ?? []);
    }
  };
  return (tree: HtmlNode) => walk(tree.children ?? []);
}

// rel and loading are added after the sanitizer, so the allow-list never has to admit them
// from the author's Markdown.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype)
  .use(rehypeSanitize, SCHEMA)
  .use(settle)
  .use(rehypeStringify);

/** The Markdown as HTML that is safe to put in a page as it is. */
export function renderMarkdown(markdown: string): string {
  return String(processor.processSync(markdown));
}

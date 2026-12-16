import { existsSync } from "node:fs";
import { join } from "node:path";
import { DOCS_LINKS, DOCS_URL } from "@papertwig/core/docs-links";
import { describe, expect, it } from "vitest";

// The dashboard links to these pages (core docs-links.ts): renaming or moving one must
// update the link too.
const content = join(import.meta.dirname, "content", "docs");

describe("pages the dashboard links to", () => {
  it.each(Object.entries(DOCS_LINKS))("%s exists", (_name, url) => {
    expect(url.startsWith(`${DOCS_URL}/`)).toBe(true);
    const path = new URL(url).pathname.replace(/^\/|\/$/g, "");
    const found = [".md", ".mdx"].some((ext) => existsSync(join(content, `${path}${ext}`)));
    expect(found).toBe(true);
  });
});

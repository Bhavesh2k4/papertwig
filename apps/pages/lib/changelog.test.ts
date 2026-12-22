import type { ChangelogPost } from "@papertwig/core/changelog";
import { describe, expect, it, vi } from "vitest";
import { type ChangelogDeps, changelogFeed, loadChangelog } from "./changelog.ts";

const post = (n: number, over: Partial<ChangelogPost> = {}): ChangelogPost => ({
  id: `p${n}`,
  slug: `post-${n}`,
  title: `Post ${n}`,
  html: `<p>Body ${n}</p>`,
  tags: ["new"],
  publishedAt: new Date(Date.UTC(2026, 11, 22 - n)).toISOString(),
  updatedAt: "2026-12-22T00:00:00.000Z",
  ...over,
});
const copy = { v: 1 as const, posts: [post(1)], builtAt: "2026-12-22T00:00:00Z" };

function deps(over: Partial<ChangelogDeps> = {}) {
  return {
    readFromKv: vi.fn<ChangelogDeps["readFromKv"]>(async () => copy),
    readFromDb: vi.fn<ChangelogDeps["readFromDb"]>(async () => ({
      boardId: "b",
      workspaceId: "w",
      copy,
    })),
    rebuild: vi.fn<ChangelogDeps["rebuild"]>(async () => {}),
    ...over,
  };
}

describe("loadChangelog", () => {
  it("reads the KV copy, not the database", async () => {
    const d = deps();
    expect(await loadChangelog("acme", d)).toEqual([post(1)]);
    expect(d.readFromKv).toHaveBeenCalledWith("acme");
    expect(d.readFromDb).not.toHaveBeenCalled();
  });

  it("reads the database once and queues the copy when it is missing or another version", async () => {
    for (const cached of [null, { ...copy, v: 2 }, { v: 1 }]) {
      const d = deps({ readFromKv: vi.fn(async () => cached) });
      expect(await loadChangelog("acme", d)).toEqual([post(1)]);
      expect(d.rebuild).toHaveBeenCalledWith({ boardId: "b", workspaceId: "w", copy });
    }
    const gone = deps({ readFromKv: vi.fn(async () => null), readFromDb: vi.fn(async () => null) });
    expect(await loadChangelog("acme", gone)).toEqual([]);
    expect(gone.rebuild).not.toHaveBeenCalled();
  });
});

describe("changelogFeed", () => {
  it("lists the newest 20 posts with absolute links, tags and full text", () => {
    const posts = Array.from({ length: 25 }, (_, i) => post(i + 1));
    const xml = changelogFeed(posts, "Acme & Co", "https://acme.papertwig.link");
    expect(xml).toMatch(/^<\?xml/);
    expect(xml).toContain("<title>Acme &amp; Co changelog</title>");
    expect(xml.match(/<item>/g)).toHaveLength(20);
    expect(xml).toContain("<link>https://acme.papertwig.link/changelog/post-1</link>");
    expect(xml).not.toContain("post-21<");
    expect(xml).toContain("<![CDATA[<p>Body 1</p>]]>");
    expect(xml).toContain("<category>New</category>");
    expect(xml).toContain('href="https://acme.papertwig.link/changelog/rss.xml"');
  });

  it("keeps a post's text whole even when it holds the CDATA end marker", () => {
    const xml = changelogFeed(
      [post(1, { html: "<p>a ]]&gt; b ]]> c</p>" })],
      "Acme",
      "https://acme.test",
    );
    expect(xml).toContain("<![CDATA[<p>a ]]&gt; b ]]]]><![CDATA[> c</p>]]>");
  });

  it("is an empty feed when nothing is published", () => {
    const xml = changelogFeed([], "Acme", "https://acme.test");
    expect(xml).not.toContain("<item>");
    expect(xml).toContain("<link>https://acme.test/changelog</link>");
  });
});

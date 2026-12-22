import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown.ts";

describe("renderMarkdown", () => {
  it("renders what Markdown makes, with headings a level down", () => {
    const html = renderMarkdown(
      "# Dark mode\n\nNow **on** for _everyone_, see `theme`.\n\n- one\n- two\n\n## Notes\n\n> quoted",
    );
    expect(html).toContain("<h2>Dark mode</h2>");
    expect(html).toContain("<strong>on</strong>");
    expect(html).toContain("<em>everyone</em>");
    expect(html).toContain("<code>theme</code>");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain("<h3>Notes</h3>");
    expect(html).toContain("<blockquote>");
    expect(html).not.toContain("<h1");
  });

  it("keeps GitHub's tables, strikethrough, task lists and code languages", () => {
    const html = renderMarkdown(
      "| a | b |\n|:-|-:|\n| 1 | 2 |\n\n~~old~~\n\n- [x] done\n\n```ts\nconst a = 1;\n```",
    );
    expect(html).toContain("<table>");
    expect(html).toContain('<td align="right">2</td>');
    expect(html).toContain("<del>old</del>");
    expect(html).toContain('<input type="checkbox" checked disabled>');
    expect(html).toContain('<code class="language-ts">');
  });

  it("links to the web or mail only, never followed, never opening this page", () => {
    const html = renderMarkdown(
      "[ok](https://example.com) [mail](mailto:a@example.com) [bad](javascript:alert(1)) [data](data:text/html,x) [vb](vbscript:x)",
    );
    expect(html).toContain(
      '<a href="https://example.com" rel="nofollow noopener noreferrer">ok</a>',
    );
    expect(html).toContain('href="mailto:a@example.com"');
    expect(html).not.toMatch(/javascript:|data:|vbscript:/i);
    expect(html).toContain('<a rel="nofollow noopener noreferrer">bad</a>');
  });

  it("shows images from https only, lazily; any other is its description", () => {
    const html = renderMarkdown(
      "![shot](https://example.com/a.png) ![plain](http://example.com/b.png) ![](data:x)",
    );
    expect(html).toBe(
      '<p><img src="https://example.com/a.png" alt="shot" loading="lazy"> plain </p>',
    );
  });

  it("drops raw HTML, scripts, styles, frames and event attributes", () => {
    const attacks = [
      "<script>alert(1)</script>",
      '<img src=x onerror="alert(1)">',
      "<iframe src=https://evil.example></iframe>",
      "<style>body{display:none}</style>",
      '<a href="https://example.com" onclick="alert(1)">x</a>',
      "<svg><script>alert(1)</script></svg>",
      '<form action="https://evil.example"><input name="password"></form>',
      '<div style="position:fixed">cover</div>',
      '[x](https://example.com "a" onmouseover="alert(1)")',
      "<details open ontoggle=alert(1)>",
    ];
    for (const attack of attacks) {
      const html = renderMarkdown(attack);
      // No such element, and no event or style attribute inside any tag (as text it is fine).
      expect(html, attack).not.toMatch(/<(script|iframe|style|svg|form|div|details|input)/i);
      expect(html, attack).not.toMatch(/<[^>]+\s(on\w+|style)=/i);
    }
  });

  it("escapes text, and prefixes ids so a post can't take over the page's", () => {
    expect(renderMarkdown("1 < 2 & 3 > 2")).toBe("<p>1 &#x3C; 2 &#x26; 3 > 2</p>");
    const notes = renderMarkdown("Text[^1]\n\n[^1]: A note.");
    expect(notes).not.toMatch(/id="(?!user-content-)/);
  });
});

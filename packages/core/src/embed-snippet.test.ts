import { describe, expect, it } from "vitest";
import { boardSnippet, embedSnippets, launcherSnippet } from "./embed-snippet.ts";

describe("embedSnippets", () => {
  it("loads the loader from the form's own host and names the form", () => {
    const { inline, popup } = embedSnippets("https://acme.papertwig.link/waitlist", "Join");
    const script = '<script src="https://acme.papertwig.link/w.js" async></script>';
    expect(inline).toBe(`<div data-papertwig-form="waitlist"></div>\n${script}`);
    expect(popup).toBe(
      `<button type="button" data-papertwig-popup="waitlist">Join</button>\n${script}`,
    );
  });

  it("keeps the port of a local build", () => {
    const { inline } = embedSnippets("http://e2e-1.localhost:4302/apply", "Apply");
    expect(inline).toContain('src="http://e2e-1.localhost:4302/w.js"');
  });

  it("escapes the button's label", () => {
    const { popup } = embedSnippets(
      "https://acme.papertwig.link/apply",
      `Tom & Jerry's "<b>form</b>"`,
    );
    expect(popup).toContain(">Tom &amp; Jerry's &quot;&lt;b&gt;form&lt;/b&gt;&quot;</button>");
    expect(popup).not.toContain("<b>");
  });
});

describe("launcherSnippet", () => {
  it("places the launcher and loads the loader from the project's pages host", () => {
    expect(launcherSnippet("https://acme.papertwig.link/feedback")).toBe(
      '<div data-papertwig-feedback></div>\n<script src="https://acme.papertwig.link/w.js" async></script>',
    );
  });

  it("carries the button's own words, escaped, and leaves out the usual ones", () => {
    const code = (label: string) => launcherSnippet("https://acme.papertwig.link", label);
    expect(code(' Say "hi" <b> ')).toContain(
      '<div data-papertwig-feedback data-papertwig-label="Say &quot;hi&quot; &lt;b&gt;"></div>',
    );
    expect(code("  ")).toBe(code("What's new"));
    expect(code("What's new")).not.toContain("data-papertwig-label");
  });
});

describe("boardSnippet", () => {
  it("places the tab and loads the loader from the project's pages host", () => {
    expect(boardSnippet("https://acme.papertwig.link/feedback", "roadmap")).toBe(
      '<div data-papertwig-board="roadmap"></div>\n<script src="https://acme.papertwig.link/w.js" async></script>',
    );
  });
});

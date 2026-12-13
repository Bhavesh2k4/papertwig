import { describe, expect, it } from "vitest";
import { embedSiteSource, embedSitesProblem, frameAncestors } from "./embed-sites.ts";
import { FormDraft } from "./form.ts";

describe("embedSiteSource", () => {
  it("reads a site the ways owners type it", () => {
    for (const [entry, source] of [
      ["example.com", "https://example.com"],
      ["  Example.COM  ", "https://example.com"],
      ["https://example.com", "https://example.com"],
      ["https://example.com/", "https://example.com"],
      ["www.example.co.uk", "https://www.example.co.uk"],
      ["*.example.com", "https://*.example.com"],
      ["https://*.example.com", "https://*.example.com"],
      ["example.com:8443", "https://example.com:8443"],
      ["my-site.xn--p1ai", "https://my-site.xn--p1ai"],
      ["localhost:3000", "http://localhost:3000"],
      ["http://app.localhost:5173", "http://app.localhost:5173"],
      ["https://localhost", "https://localhost"],
    ]) {
      expect(embedSiteSource(entry as string), entry).toBe(source);
    }
  });

  it("refuses anything that is not one plain site", () => {
    for (const entry of [
      "",
      "   ",
      "*",
      "*.com",
      "com",
      "http://example.com",
      "ftp://example.com",
      "example.com/path",
      "https://example.com/form",
      "example.com?x=1",
      "example.com#top",
      "example.com https://evil.example",
      "example.com;script-src *",
      "example.com,evil.example",
      "'self'",
      "'none'",
      '"example.com"',
      "user@example.com",
      "https://user:pass@example.com",
      "10.0.0.1",
      "192.168.1.10:8080",
      "[::1]",
      "-example.com",
      "example-.com",
      "exa_mple.com",
      "éxample.com",
      "example.com:0",
      "example.com:70000",
      "*.*.example.com",
      "a.*.example.com",
      `${"a".repeat(64)}.com`,
      `${"a.".repeat(130)}com`,
    ]) {
      expect(embedSiteSource(entry), entry).toBeNull();
    }
  });
});

describe("frameAncestors", () => {
  it("lets any site frame the form while none is listed", () => {
    expect(frameAncestors(undefined)).toBe("*");
    expect(frameAncestors([])).toBe("*");
  });

  it("lists only the given sites, once each", () => {
    expect(frameAncestors(["example.com", "https://example.com/", "*.shop.example"])).toBe(
      "https://example.com https://*.shop.example",
    );
  });

  it("drops what is not a site, and refuses every site when nothing is left", () => {
    expect(frameAncestors(["example.com", "x;y"])).toBe("https://example.com");
    expect(frameAncestors(["'self'; script-src *"])).toBe("'none'");
  });
});

describe("embedSitesProblem", () => {
  it("points at the first entry that is not a site", () => {
    expect(embedSitesProblem(["example.com", "*.shop.example"])).toBeNull();
    expect(embedSitesProblem(["example.com", "example.com/form", "x"])).toBe("example.com/form");
  });
});

describe("the form's settings", () => {
  const base = { layout: "single", questions: [] };
  it("accept up to 10 sites", () => {
    const sites = Array.from({ length: 10 }, (_, i) => `site${i}.example`);
    expect(FormDraft.safeParse({ ...base, settings: { embedSites: sites } }).success).toBe(true);
    const more = [...sites, "eleven.example"];
    expect(FormDraft.safeParse({ ...base, settings: { embedSites: more } }).success).toBe(false);
  });

  it("refuse an entry that is not a site, naming the fix", () => {
    const r = FormDraft.safeParse({ ...base, settings: { embedSites: ["example.com/form"] } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toContain("example.com or *.example.com");
  });
});

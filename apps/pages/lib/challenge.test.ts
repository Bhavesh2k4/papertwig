import { describe, expect, it, vi } from "vitest";
import { challengeHtml, challengeParent, challengeUrl } from "./challenge.ts";
import { securityHeaders } from "./security-headers.ts";

const site = {
  protocol: "https:" as const,
  hostSuffix: ".papertwig.link",
  customHost: vi.fn(async (h: string) => (h === "forms.example.com" ? "acme" : null)),
};

describe("challengeParent", () => {
  it("allows the project's own listed custom domain", async () => {
    expect(await challengeParent(site, "acme.papertwig.link", "forms.example.com")).toBe(
      "forms.example.com",
    );
  });

  it("refuses another project's domain, an unlisted one, or a request not on a pages host", async () => {
    expect(await challengeParent(site, "other.papertwig.link", "forms.example.com")).toBeNull();
    expect(await challengeParent(site, "acme.papertwig.link", "evil.example.org")).toBeNull();
    expect(await challengeParent(site, "forms.example.com", "forms.example.com")).toBeNull();
    expect(await challengeParent(site, "acme.papertwig.link", null)).toBeNull();
    expect(await challengeParent(site, null, "forms.example.com")).toBeNull();
    expect(await challengeParent(site, "acme.papertwig.link", "forms.example.com:8443")).toBeNull();
    expect(await challengeParent(site, "acme.papertwig.link", "Forms.example.com")).toBeNull();
    const { customHost: _, ...plain } = site;
    expect(await challengeParent(plain, "acme.papertwig.link", "forms.example.com")).toBeNull();
  });
});

describe("challengeUrl", () => {
  it("names the parent, and the form when embedded", () => {
    expect(challengeUrl("https://acme.papertwig.link", "forms.example.com", null)).toBe(
      "https://acme.papertwig.link/api/challenge?parent=forms.example.com",
    );
    expect(challengeUrl("https://acme.papertwig.link", "forms.example.com", "join")).toBe(
      "https://acme.papertwig.link/api/challenge?parent=forms.example.com&embed=join",
    );
  });
});

describe("challengeHtml", () => {
  it("posts tokens only to the parent's origin", () => {
    const html = challengeHtml("0xKEY", "https://forms.example.com");
    expect(html).toContain('var parentOrigin = "https://forms.example.com";');
    expect(html).toContain('var siteKey = "0xKEY";');
    expect(html).toContain(
      'postMessage({ type: "papertwig:turnstile", token: token }, parentOrigin)',
    );
  });

  it("cannot be closed early by a value", () => {
    const html = challengeHtml("</script><script>alert(1)</script>", "https://a.example.com");
    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).toContain("\\u003c/script>");
  });
});

describe("security headers for the frame", () => {
  it("lets the given sites frame it, without X-Frame-Options", () => {
    const h = securityHeaders("/api/challenge", "https://forms.example.com");
    expect(h["content-security-policy"]).toBe(
      "frame-ancestors https://forms.example.com; base-uri 'self'; object-src 'none'",
    );
    expect(h["x-frame-options"]).toBeUndefined();
    expect(securityHeaders("/api/challenge")["content-security-policy"]).toContain(
      "frame-ancestors 'none'",
    );
  });
});

import { describe, expect, it } from "vitest";
import {
  jsonLd,
  WALL_ERRORS,
  WALL_PICKED_MAX,
  WALL_SITES_MAX,
  type WallCard,
  WallInput,
  wallAncestors,
  wallProblems,
  wallReviews,
  wallSnippet,
  wallTheme,
} from "./testimonial-wall.ts";

const id = (n: number) => `0190a000-0000-7000-8000-${String(n).padStart(12, "0")}`;

const valid = {
  name: " Home page ",
  slug: "Home-Page",
  layout: "masonry",
  pick: "all",
  tags: "",
  minRating: "",
  picked: [],
  theme: "plain",
  sites: "",
};

const problems = (input: Record<string, unknown>) => {
  const r = WallInput.safeParse({ ...valid, ...input });
  return r.success ? {} : wallProblems(r.error.issues);
};

describe("WallInput", () => {
  it("cleans a wall's settings: trimmed name, lower-case address, tags and sites", () => {
    const r = WallInput.parse({
      ...valid,
      pick: "filter",
      tags: " Pricing, pricing , launch,",
      minRating: "4",
      sites: "example.com\nhttps://example.com/\n*.acme.io, localhost:3000\n",
    });
    expect(r).toMatchObject({
      name: "Home page",
      slug: "home-page",
      tags: ["pricing", "launch"],
      minRating: 4,
      sites: ["https://example.com", "https://*.acme.io", "http://localhost:3000"],
    });
    expect(WallInput.parse(valid).minRating).toBeNull();
  });

  it("refuses a bad name, address, layout, look or site", () => {
    expect(problems({ name: "  " }).name).toBe(WALL_ERRORS.name);
    expect(problems({ name: "x".repeat(61) }).name).toBe(WALL_ERRORS.nameLong);
    for (const slug of ["", "a--b", "-a", "a_b", "ä", "a/b"]) {
      expect(problems({ slug }).slug, slug).toBe(WALL_ERRORS.slug);
    }
    expect(problems({ slug: "a".repeat(41) }).slug).toBe(WALL_ERRORS.slugLong);
    expect(problems({ layout: "grid" }).layout).toBe(WALL_ERRORS.layout);
    expect(problems({ theme: "neon" }).theme).toBe(WALL_ERRORS.theme);
    expect(problems({ minRating: "6" }).minRating).toBeDefined();
    for (const sites of ["example.com/path", "http://example.com", "a;b", "'self'", "*.com"]) {
      expect(problems({ sites }).sites, sites).toBe(WALL_ERRORS.sites);
    }
    const many = Array.from({ length: WALL_SITES_MAX + 1 }, (_, i) => `s${i}.example.com`);
    expect(problems({ sites: many.join("\n") }).sites).toBe(WALL_ERRORS.sitesMax);
  });

  it("needs a tag or a rating to filter by, and a testimonial to pick by hand", () => {
    expect(problems({ pick: "filter" }).tags).toBe(WALL_ERRORS.filter);
    expect(problems({ pick: "filter", minRating: "3" })).toEqual({});
    expect(problems({ pick: "filter", tags: "launch" })).toEqual({});
    expect(problems({ pick: "hand" }).picked).toBe(WALL_ERRORS.hand);
    expect(problems({ pick: "hand", picked: [id(1)] })).toEqual({});
    expect(problems({ pick: "hand", picked: ["nope"] }).picked).toBe(WALL_ERRORS.hand);
    const tooMany = Array.from({ length: WALL_PICKED_MAX + 1 }, (_, i) => id(i));
    expect(problems({ pick: "hand", picked: tooMany }).picked).toBe(WALL_ERRORS.handMax);
    expect(problems({ tags: Array.from({ length: 11 }, (_, i) => `t${i}`).join(",") }).tags).toBe(
      WALL_ERRORS.tags,
    );
  });
});

describe("wallTheme", () => {
  it("is a form preset's colours and font, and nothing for the plain look", () => {
    expect(wallTheme("plain")).toBeUndefined();
    expect(wallTheme("sand")).toEqual({ background: "#f6efe1", button: "#9a3412", font: "lora" });
    expect(wallTheme("nope")).toBeUndefined();
  });
});

describe("wallAncestors", () => {
  it("lets any site frame a wall with no sites, the listed ones otherwise, none when locked", () => {
    expect(wallAncestors({ state: "open", sites: [] })).toBe("*");
    expect(wallAncestors({ state: "open", sites: ["https://a.com", "https://*.b.io"] })).toBe(
      "https://a.com https://*.b.io",
    );
    expect(wallAncestors({ state: "locked", sites: [] })).toBe("'none'");
  });
});

describe("wallSnippet", () => {
  it("is the loader with the wall's attribute", () => {
    expect(wallSnippet("https://acme.papertwig.link", "home")).toBe(
      '<div data-papertwig-wall="home"></div>\n<script src="https://acme.papertwig.link/w.js" async></script>',
    );
  });
});

const card = (over: Partial<WallCard>): WallCard => ({
  id: id(1),
  text: "Great",
  rating: 5,
  name: "Sam Example",
  role: null,
  handle: null,
  avatar: null,
  post: null,
  video: null,
  ...over,
});

describe("wallReviews", () => {
  it("lists only rated testimonials, with their average to one decimal", () => {
    const data = wallReviews("Acme", [
      card({ rating: 5 }),
      card({ rating: 4, name: "Lee" }),
      card({ rating: 4 }),
      card({
        rating: null,
        post: { platform: "x", url: "https://x.com/a/status/1", postedOn: "2026-12-01" },
      }),
    ]) as {
      "@type": string;
      name: string;
      aggregateRating: { ratingValue: number; reviewCount: number };
      review: { author: { name: string }; reviewRating: { ratingValue: number } }[];
    };
    expect(data["@type"]).toBe("Product");
    expect(data.name).toBe("Acme");
    expect(data.aggregateRating).toMatchObject({ ratingValue: 4.3, reviewCount: 3 });
    expect(data.review).toHaveLength(3);
    expect(data.review[1]).toMatchObject({
      author: { name: "Lee" },
      reviewRating: { ratingValue: 4 },
    });
  });

  it("is null when nothing shown has a rating (only posts, or none)", () => {
    expect(wallReviews("Acme", [])).toBeNull();
    expect(
      wallReviews("Acme", [
        card({
          rating: null,
          post: { platform: "reddit", url: "https://reddit.com/r/a", postedOn: "2026-12-01" },
        }),
      ]),
    ).toBeNull();
  });
});

describe("jsonLd", () => {
  it("escapes < so a testimonial cannot end the script element", () => {
    const out = jsonLd({ reviewBody: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ reviewBody: "</script><script>alert(1)</script>" });
  });
});

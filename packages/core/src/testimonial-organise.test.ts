import { describe, expect, it } from "vitest";
import {
  AddTestimonialTag,
  addTagMessage,
  cleanTag,
  isCleanQuery,
  isFiltered,
  parseTestimonialFilters,
  SEARCH_MAX,
  splitTags,
  TAG_ERRORS,
  TestimonialTagsEdit,
  testimonialsHref,
  testimonialTag,
} from "./testimonial-organise.ts";

const projectId = "0198a5d2-0000-7000-8000-000000000001";
const id = "0198a5d2-0000-7000-8000-000000000002";

describe("tags", () => {
  it("writes each tag one way: case, spaces and composed accents", () => {
    expect(cleanTag("  Pricing \t Page ")).toBe("pricing page");
    // "é" typed as e plus a combining accent is the same tag as "é".
    expect(cleanTag("Cafe\u0301")).toBe(cleanTag("CAFÉ"));
    expect(cleanTag("Café")).toBe("café");
  });

  it("splits on commas, dropping blanks and repeats", () => {
    expect(splitTags("Pricing, pricing , launch,, ,")).toEqual(["pricing", "launch"]);
    expect(splitTags("")).toEqual([]);
  });

  it("takes letters, numbers, spaces and hyphens, in any script", () => {
    for (const ok of ["b2b", "case-study", "pricing page", "日本", "ürün", "a"]) {
      expect(testimonialTag.safeParse(ok).success, ok).toBe(true);
    }
    for (const bad of ["c++", "#launch", "-start", "end-", "a/b", "<b>", "🎉", "a_b"]) {
      const result = testimonialTag.safeParse(bad);
      expect(result.success, bad).toBe(false);
      expect(result.error?.issues[0]?.message).toBe(TAG_ERRORS.characters);
    }
  });

  it("refuses an empty tag and one over 30 characters, after cleaning", () => {
    expect(testimonialTag.safeParse("   ").error?.issues[0]?.message).toBe(TAG_ERRORS.empty);
    expect(testimonialTag.safeParse("a".repeat(30)).success).toBe(true);
    expect(testimonialTag.safeParse(`  ${"a".repeat(30)}  `).data).toBe("a".repeat(30));
    expect(testimonialTag.safeParse("a".repeat(31)).error?.issues[0]?.message).toBe(
      TAG_ERRORS.tooLong,
    );
  });

  it("edits up to 10 tags; repeats do not count, and an empty box removes them all", () => {
    const edit = (tags: string) => TestimonialTagsEdit.safeParse({ projectId, id, tags });
    expect(edit("Pricing, Launch").data?.tags).toEqual(["pricing", "launch"]);
    expect(edit("").data?.tags).toEqual([]);
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    expect(edit(ten.join(",")).success).toBe(true);
    expect(edit([...ten, "t0", "T1"].join(",")).data?.tags).toEqual(ten);
    expect(edit([...ten, "t10"].join(",")).error?.issues[0]?.message).toBe(TAG_ERRORS.tooMany);
    expect(edit("fine, c++").error?.issues[0]?.message).toBe(TAG_ERRORS.characters);
    expect(TestimonialTagsEdit.safeParse({ projectId, id: "x", tags: "" }).success).toBe(false);
  });

  it("adds one tag to 1 to 100 testimonials", () => {
    const add = (ids: string[], tag = "Launch") =>
      AddTestimonialTag.safeParse({ projectId, tag, ids });
    expect(add([id]).data?.tag).toBe("launch");
    expect(add([]).success).toBe(false);
    expect(add(Array.from({ length: 101 }, () => id)).success).toBe(false);
    expect(add([id], "").success).toBe(false);
    expect(add([id], "a, b").success).toBe(false);
  });

  it("says how many took the tag, and how many were full", () => {
    expect(addTagMessage("launch", 4, 0)).toBe("Added “launch” to 4 testimonials.");
    expect(addTagMessage("launch", 1, 1)).toBe(
      "Added “launch” to 1 testimonial. 1 already has 10 tags.",
    );
    expect(addTagMessage("launch", 0, 2)).toBe("No tag added: 2 already have 10 tags.");
    expect(addTagMessage("launch", 0, 0)).toBe("They already have “launch”.");
  });
});

describe("filters", () => {
  it("reads the tab, search, rating and tag from the address", () => {
    expect(
      parseTestimonialFilters({ show: "approved", q: "  great  ", rating: "4", tag: "Launch" }),
    ).toEqual({ show: "approved", q: "great", rating: 4, tag: "launch" });
  });

  it("leaves out what it does not understand, never an error", () => {
    expect(
      parseTestimonialFilters({ show: "spam", q: undefined, rating: "4.5", tag: "c++" }),
    ).toEqual({ show: "pending", q: "", rating: undefined, tag: undefined });
    expect(parseTestimonialFilters({ page: "3" }).page).toBe(3);
    for (const page of ["", "0", "1", "-2", "2.5", "x"]) {
      expect(parseTestimonialFilters({ page }).page, page).toBeUndefined();
    }
    for (const rating of ["", "0", "6", "x", "1e1"]) {
      expect(parseTestimonialFilters({ rating }).rating, rating).toBeUndefined();
    }
    expect(parseTestimonialFilters({ tag: "" }).tag).toBeUndefined();
    expect(parseTestimonialFilters({ show: ["rejected", "approved"] }).show).toBe("rejected");
    expect(parseTestimonialFilters({}).show).toBe("pending");
  });

  it("cuts a long search", () => {
    expect(parseTestimonialFilters({ q: "a".repeat(500) }).q).toHaveLength(SEARCH_MAX);
  });

  it("knows when something is filtered (the tab alone is not)", () => {
    expect(isFiltered({ show: "approved", q: "" })).toBe(false);
    expect(isFiltered({ show: "pending", q: "x" })).toBe(true);
    expect(isFiltered({ show: "pending", q: "", rating: 5 })).toBe(true);
    expect(isFiltered({ show: "pending", q: "", tag: "launch" })).toBe(true);
  });

  it("writes the address with only what is set, encoded", () => {
    const base = "/dashboard/projects/acme/testimonials";
    expect(testimonialsHref(base, { show: "pending", q: "" })).toBe(base);
    expect(
      testimonialsHref(base, { show: "approved", q: "a&b=c %", rating: 4, tag: "pricing page" }),
    ).toBe(`${base}?show=approved&q=a%26b%3Dc+%25&rating=4&tag=pricing+page`);
    expect(testimonialsHref(base, { show: "pending", q: "", as: "list", page: 2 })).toBe(
      `${base}?as=list&page=2`,
    );
  });

  it("knows an address that needs cleaning: empty fields, case, repeats, the default tab", () => {
    const clean = (query: Record<string, string | string[] | undefined>) =>
      isCleanQuery(query, parseTestimonialFilters(query));
    expect(clean({})).toBe(true);
    expect(clean({ show: "approved", q: "great", rating: "4", tag: "launch" })).toBe(true);
    expect(clean({ q: "a&b" })).toBe(true);
    expect(clean({ q: "", rating: "", tag: "launch" })).toBe(false);
    expect(clean({ tag: "Launch" })).toBe(false);
    expect(clean({ q: " great " })).toBe(false);
    expect(clean({ show: "pending" })).toBe(false);
    expect(clean({ rating: "9" })).toBe(false);
    expect(clean({ show: "approved", page: "2" })).toBe(true);
    expect(clean({ page: "1" })).toBe(false);
    expect(clean({ as: "list" })).toBe(true);
    expect(clean({ as: "cards" })).toBe(false);
    expect(clean({ q: ["a", "b"] })).toBe(false);
    // Other parameters are not the queue's business.
    expect(clean({ utm_source: "mail" })).toBe(true);
  });
});

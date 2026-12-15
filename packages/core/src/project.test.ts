import { describe, expect, it } from "vitest";
import { CreateProjectInput, ProjectName, ProjectSlug, RenameProjectInput } from "./project.ts";
import { RESERVED_SLUGS, suggestProjectSlug } from "./project-rules.ts";

const slugError = (value: unknown) => {
  const r = ProjectSlug.safeParse(value);
  return r.success ? undefined : r.error.issues[0]?.message;
};

describe("ProjectSlug", () => {
  it("accepts letters, digits and single hyphens", () => {
    for (const ok of ["abc", "my-site", "launch-2027", "a1b", "x".repeat(40), "a-b-c"]) {
      expect(ProjectSlug.parse(ok)).toBe(ok);
    }
  });

  it("trims and lower-cases before checking", () => {
    expect(ProjectSlug.parse("  My-Site ")).toBe("my-site");
  });

  it("refuses lengths outside 3 to 40", () => {
    expect(slugError("ab")).toBe("Use at least 3 characters.");
    expect(slugError("x".repeat(41))).toBe("Use 40 characters or fewer.");
    expect(slugError("   ab   ")).toBe("Use at least 3 characters.");
  });

  it("refuses hyphens at the ends, double hyphens and punycode", () => {
    for (const bad of ["-abc", "abc-", "a--b", "xn--80ak6aa92e", "---"]) {
      expect(ProjectSlug.safeParse(bad).success).toBe(false);
    }
  });

  it("refuses other characters, including Unicode lookalikes", () => {
    for (const bad of [
      "my_site",
      "my.site",
      "my site",
      "café",
      "раураl",
      "a/b",
      "ａbc",
      "ab\ncd",
    ]) {
      expect(ProjectSlug.safeParse(bad).success).toBe(false);
    }
  });

  it("refuses every reserved word, also in capitals or with spaces", () => {
    for (const word of RESERVED_SLUGS) {
      expect(slugError(word)).toBe("That address is reserved. Choose another.");
      expect(slugError(` ${word.toUpperCase()} `)).toBe(
        "That address is reserved. Choose another.",
      );
    }
    expect(RESERVED_SLUGS.has("www")).toBe(true);
    expect(RESERVED_SLUGS.has("app")).toBe(true);
    expect(RESERVED_SLUGS.has("api")).toBe(true);
    expect(RESERVED_SLUGS.has("admin")).toBe(true);
  });

  it("allows words that only contain a reserved word", () => {
    expect(ProjectSlug.parse("my-app")).toBe("my-app");
    expect(ProjectSlug.parse("apis")).toBe("apis");
  });

  it("refuses non-strings", () => {
    expect(ProjectSlug.safeParse(null).success).toBe(false);
    expect(ProjectSlug.safeParse(123).success).toBe(false);
  });
});

describe("ProjectName", () => {
  it("trims and needs 1 to 60 characters", () => {
    expect(ProjectName.parse("  Launch  ")).toBe("Launch");
    expect(ProjectName.safeParse("   ").success).toBe(false);
    expect(ProjectName.safeParse("x".repeat(60)).success).toBe(true);
    expect(ProjectName.safeParse("x".repeat(61)).success).toBe(false);
  });

  it("keeps markup as plain text (React escapes it when shown)", () => {
    expect(ProjectName.parse("<b>Hi</b>")).toBe("<b>Hi</b>");
  });
});

describe("inputs", () => {
  it("create needs a name and a slug", () => {
    expect(CreateProjectInput.parse({ name: "Launch", slug: "Launch" })).toEqual({
      name: "Launch",
      slug: "launch",
    });
    expect(CreateProjectInput.safeParse({ name: "Launch" }).success).toBe(false);
  });

  it("rename needs a UUID id and ignores extra fields", () => {
    const id = "0193a9f2-7b1c-7c3e-9a4b-1234567890ab";
    expect(RenameProjectInput.parse({ id, name: "New", workspaceId: "other" })).toEqual({
      id,
      name: "New",
    });
    expect(RenameProjectInput.safeParse({ id: "1 or 1=1", name: "New" }).success).toBe(false);
  });
});

describe("suggestProjectSlug", () => {
  it("turns a name into an address the slug rules accept", () => {
    expect(suggestProjectSlug("Launch waitlist")).toBe("launch-waitlist");
    expect(suggestProjectSlug("  Café   Crème! ")).toBe("cafe-creme");
    expect(suggestProjectSlug("A--B__C")).toBe("a-b-c");
    expect(ProjectSlug.safeParse(suggestProjectSlug("My Site 2027")).success).toBe(true);
  });

  it("is empty when nothing is left, and never ends in a hyphen", () => {
    expect(suggestProjectSlug("東京")).toBe("");
    expect(suggestProjectSlug("!!!")).toBe("");
    const long = suggestProjectSlug(`${"a".repeat(39)} b`);
    expect(long).toBe("a".repeat(39));
    expect(long.length).toBeLessThanOrEqual(40);
  });
});

import { describe, expect, it } from "vitest";
import { RESERVED_FORM_SLUGS } from "./form-meta.ts";
import {
  ADD_TESTIMONIAL_ERRORS,
  AddTestimonialFields,
  AVATAR_MAX_BYTES,
  addTestimonialProblems,
  DECISION_ERRORS,
  decisionMessage,
  initialsOf,
  LISTED_TESTIMONIALS,
  prepareAvatar,
  SubmitTestimonialFields,
  TESTIMONIAL_ERRORS,
  TESTIMONIAL_PATHS,
  TESTIMONIAL_TEXT_MAX,
  TestimonialsDecision,
  testimonialProblems,
  testimonialsFullMessage,
} from "./testimonial.ts";

const enc = new TextEncoder();
const KEY = "0190a000-0000-7000-8000-000000000001";
const valid = {
  rating: "5",
  text: "Lovely tool",
  name: "Ada Lovelace",
  consent: "yes",
  submitKey: KEY,
};

// biome-ignore format: one chunk per line
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...[0, 0, 0, 13], ...enc.encode("IHDR"), ...new Array(13).fill(0), 1, 2, 3, 4,
  ...[0, 0, 0, 4], ...enc.encode("tEXt"), ...enc.encode("a\0bc"), 1, 2, 3, 4,
  ...[0, 0, 0, 0], ...enc.encode("IEND"), 1, 2, 3, 4,
]);

describe("SubmitTestimonialFields", () => {
  it("takes a rating from the form's text, trims and defaults the role", () => {
    const parsed = SubmitTestimonialFields.parse({ ...valid, text: "  Lovely tool  " });
    expect(parsed).toMatchObject({ rating: 5, text: "Lovely tool", role: "" });
  });

  it("needs consent: an unticked box sends nothing", () => {
    const { consent: _, ...rest } = valid;
    const result = SubmitTestimonialFields.safeParse(rest);
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(testimonialProblems(result.error.issues)).toEqual({
      consent: TESTIMONIAL_ERRORS.consent,
    });
    expect(SubmitTestimonialFields.safeParse({ ...valid, consent: "no" }).success).toBe(false);
  });

  it("refuses ratings outside 1 to 5, blank words or names, and long ones", () => {
    for (const rating of ["0", "6", "4.5", "", "five"]) {
      expect(SubmitTestimonialFields.safeParse({ ...valid, rating }).success, rating).toBe(false);
    }
    const bad = SubmitTestimonialFields.safeParse({
      ...valid,
      text: "   ",
      name: "",
      role: "r".repeat(101),
    });
    expect(bad.success).toBe(false);
    if (bad.success) return;
    expect(Object.keys(testimonialProblems(bad.error.issues)).sort()).toEqual([
      "name",
      "role",
      "text",
    ]);
    expect(
      SubmitTestimonialFields.safeParse({ ...valid, text: "x".repeat(TESTIMONIAL_TEXT_MAX + 1) })
        .success,
    ).toBe(false);
  });

  it("needs the page's key", () => {
    expect(SubmitTestimonialFields.safeParse({ ...valid, submitKey: "nope" }).success).toBe(false);
  });
});

describe("AddTestimonialFields (the dashboard's add)", () => {
  const added = {
    rating: "4",
    text: "Saved us hours",
    name: "Grace",
    permission: "yes",
    submitKey: KEY,
  };

  it("takes the same fields as the form, with the owner's permission tick", () => {
    expect(AddTestimonialFields.parse({ ...added, role: " CTO " })).toMatchObject({
      rating: 4,
      text: "Saved us hours",
      role: "CTO",
    });
  });

  it("needs the permission tick, and speaks to the owner", () => {
    const { permission: _, ...rest } = added;
    const result = AddTestimonialFields.safeParse({ ...rest, name: "" });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(addTestimonialProblems(result.error.issues)).toEqual({
      permission: ADD_TESTIMONIAL_ERRORS.permission,
      name: ADD_TESTIMONIAL_ERRORS.name,
    });
    expect(AddTestimonialFields.safeParse({ ...added, permission: "on" }).success).toBe(false);
  });

  it("refuses the same bad ratings as the form", () => {
    for (const rating of ["0", "6", "4.5", "", "five"]) {
      expect(AddTestimonialFields.safeParse({ ...added, rating }).success, rating).toBe(false);
    }
  });
});

describe("testimonialsFullMessage", () => {
  it("says how many still fit, or that none do", () => {
    expect(testimonialsFullMessage(1000, 3)).toContain("room for 3 more");
    expect(testimonialsFullMessage(15, 0)).toBe(
      "Your plan holds 15 testimonials and they are all used. Upgrade to add more.",
    );
  });
});

describe("TestimonialsDecision (the approval queue)", () => {
  const decision = { projectId: KEY, action: "approve", ids: [KEY] };

  it("takes approve, reject or delete for one to a tab's worth of testimonials", () => {
    for (const action of ["approve", "reject", "delete"]) {
      expect(TestimonialsDecision.safeParse({ ...decision, action }).success, action).toBe(true);
    }
    const tab = Array.from({ length: LISTED_TESTIMONIALS }, () => KEY);
    expect(TestimonialsDecision.safeParse({ ...decision, ids: tab }).success).toBe(true);
  });

  it("refuses another action, no ids, too many, and ids that are not ids", () => {
    const bad = [
      { ...decision, action: "publish" },
      { ...decision, action: "pending" },
      { ...decision, ids: [] },
      { ...decision, ids: Array.from({ length: LISTED_TESTIMONIALS + 1 }, () => KEY) },
      { ...decision, ids: ["../x"] },
      { ...decision, projectId: "nope" },
    ];
    for (const b of bad)
      expect(TestimonialsDecision.safeParse(b).success, JSON.stringify(b).slice(0, 60)).toBe(false);
    const none = TestimonialsDecision.safeParse({ ...decision, ids: [] });
    expect(none.success ? "" : none.error.issues[0]?.message).toBe(DECISION_ERRORS.invalid);
  });

  it("says what was done and to how many", () => {
    expect(decisionMessage("approve", 3)).toBe("Approved 3 testimonials.");
    expect(decisionMessage("reject", 1)).toBe("Rejected 1 testimonial.");
    expect(decisionMessage("delete", 1000)).toBe("Deleted 1,000 testimonials.");
  });
});

describe("prepareAvatar", () => {
  it("takes a PNG by its bytes and strips its metadata", () => {
    const result = prepareAvatar(PNG);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.avatar.contentType).toBe("image/png");
    expect(result.avatar.bytes.byteLength).toBe(PNG.byteLength - 16);
  });

  it("refuses SVG, HTML, GIF, PDF and text, whatever they are called", () => {
    const files = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      "<!doctype html><script>alert(1)</script>",
      "GIF89a\u0001\u0000",
      "%PDF-1.7",
      "just words",
    ];
    for (const f of files) {
      expect(prepareAvatar(enc.encode(f)), f).toEqual({
        ok: false,
        problem: "avatarType",
        message: TESTIMONIAL_ERRORS.avatarType,
      });
    }
  });

  it("refuses a broken image and one over 1 MB", () => {
    expect(prepareAvatar(PNG.subarray(0, 20))).toEqual({
      ok: false,
      problem: "avatarType",
      message: TESTIMONIAL_ERRORS.avatarType,
    });
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG);
    expect(prepareAvatar(big)).toEqual({
      ok: false,
      problem: "avatarSize",
      message: TESTIMONIAL_ERRORS.avatarSize,
    });
  });
});

describe("initialsOf", () => {
  it("takes the first and last words' first letters", () => {
    expect(initialsOf("ada lovelace")).toBe("AL");
    expect(initialsOf("  Grace  Brewster Hopper ")).toBe("GH");
    expect(initialsOf("Prince")).toBe("P");
    expect(initialsOf("😀 Smile")).toBe("😀S");
    expect(initialsOf("   ")).toBe("?");
  });
});

describe("testimonial paths", () => {
  it("are reserved form addresses", () => {
    for (const path of TESTIMONIAL_PATHS) expect(RESERVED_FORM_SLUGS.has(path)).toBe(true);
  });
});

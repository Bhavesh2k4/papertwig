import { describe, expect, it } from "vitest";
import { canUpgrade, heldLines, lockedBanner } from "./held-notice.ts";

describe("heldLines", () => {
  it("says nothing when nothing is held back", () => {
    expect(heldLines({}, "free")).toEqual([]);
    expect(heldLines({ responses: 0, signups: 0, emails: 0, testimonials: 0 }, "free")).toEqual([]);
  });

  it("says how many, and what brings them back", () => {
    expect(heldLines({ responses: 2_000 }, "free")).toEqual([
      "2,000 locked responses. Upgrade to Starter to unlock them.",
    ]);
    expect(heldLines({ signups: 300, emails: 12 }, "starter")).toEqual([
      "300 locked signups. Upgrade to Pro to unlock them and add them to the list.",
      "12 people are waiting for their confirmation email, because the plan’s emails for the month were used up. They go out a few at a time after an upgrade or from next month on.",
    ]);
    expect(heldLines({ testimonials: 3 }, "free")).toEqual([
      "3 testimonials are hidden: the plan’s testimonials are all in use. They’re kept, and show after an upgrade or as others are deleted, oldest first.",
    ]);
  });

  it("reads right for one", () => {
    const one = heldLines({ responses: 1, signups: 1, emails: 1, testimonials: 1 }, "free");
    expect(one).toHaveLength(4);
    for (const line of one) {
      expect(line).toMatch(/^1 (locked response\.|locked signup\.|person is|testimonial is) /);
      expect(line).not.toMatch(/oldest first|They’re|a few/);
    }
  });

  it("offers no upgrade on the largest plan", () => {
    expect([canUpgrade("free"), canUpgrade("starter"), canUpgrade("pro")]).toEqual([
      true,
      true,
      false,
    ]);
    const lines = heldLines({ responses: 5, signups: 5, emails: 5, testimonials: 5 }, "pro");
    expect(lines).toHaveLength(4);
    for (const line of lines) expect(line).not.toMatch(/upgrade/i);
    expect(lines[0]).toBe("5 locked responses. They unlock from next month on, oldest first.");
  });
});

describe("lockedBanner", () => {
  it("says nothing with none locked", () => {
    expect(lockedBanner(0, false, "free")).toBeNull();
  });

  it("counts them, and at the plan's most says the forms are closed and what opens them", () => {
    expect(lockedBanner(2_000, false, "free")).toBe(
      "2,000 locked responses. Upgrade to Starter to unlock them.",
    );
    expect(lockedBanner(5_000, true, "free")).toBe(
      "5,000 locked responses. Upgrade to Starter to unlock them. Your forms are closed until you upgrade to Starter: Free keeps no more than 5,000 locked responses.",
    );
    expect(lockedBanner(150_000, true, "pro")).toContain(
      "Your forms are closed until next month: Pro keeps no more than 150,000 locked responses.",
    );
  });
});

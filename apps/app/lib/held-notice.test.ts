import { describe, expect, it } from "vitest";
import { canUpgrade, extraBanner, heldLines, heldOf } from "./held-notice.ts";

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
      "12 unlocked signups are waiting for their confirmation email. They go out a few at a time.",
    ]);
    expect(heldLines({ testimonials: 3 }, "free")).toEqual([
      "3 testimonials are hidden: the plan’s testimonials are all in use. They’re kept, and show after an upgrade or as others are deleted, oldest first.",
    ]);
  });

  it("reads right for one", () => {
    const one = heldLines({ responses: 1, signups: 1, emails: 1, testimonials: 1 }, "free");
    expect(one).toHaveLength(4);
    for (const line of one) {
      expect(line).toMatch(
        /^1 (locked response\.|locked signup\.|unlocked signup is|testimonial is) /,
      );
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
    // Locked on the plan before, until the job that unlocks them has run.
    expect(lines[0]).toBe("5 locked responses. They are being unlocked now.");
  });

  it("on the largest plan says how far over the month is, and that they show", () => {
    expect(heldOf(5, "starter")).toEqual({ responses: 5 });
    expect(heldLines(heldOf(2_000, "pro"), "pro")).toEqual([
      "2,000 responses more than Pro’s 25,000 this month. You see them all as usual.",
    ]);
    expect(heldLines(heldOf(1, "pro"), "pro")).toEqual([
      "1 response more than Pro’s 25,000 this month. You see it as usual.",
    ]);
  });
});

describe("extraBanner", () => {
  it("says nothing with none locked", () => {
    expect(extraBanner(0, false, "free")).toBeNull();
  });

  it("counts them, and at the plan's most says the forms are closed and what opens them", () => {
    expect(extraBanner(2_000, false, "free")).toBe(
      "2,000 locked responses. Upgrade to Starter to unlock them.",
    );
    expect(extraBanner(5_000, true, "free")).toBe(
      "5,000 locked responses. Upgrade to Starter to unlock them. Your forms are closed until you upgrade to Starter: Free keeps no more than 5,000 locked responses.",
    );
    expect(extraBanner(50_000, true, "pro")).toBe(
      "50,000 responses more than Pro’s 25,000 this month. You see them all as usual. Your forms are closed until next month: Pro takes no more than 75,000 responses a month.",
    );
  });
});

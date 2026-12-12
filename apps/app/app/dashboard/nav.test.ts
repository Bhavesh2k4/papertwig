import { describe, expect, it } from "vitest";
import { isActive, navItems, titleFor } from "./nav.ts";

describe("dashboard nav", () => {
  it("has unique hrefs under /dashboard", () => {
    const hrefs = navItems.map((item) => item.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const href of hrefs) expect(href).toMatch(/^\/dashboard(\/[a-z]+)?$/);
  });

  it("gives each tool exactly one item", () => {
    const tools = navItems.flatMap((item) => (item.tool ? [item.tool] : []));
    expect(tools.sort()).toEqual(["feedback", "forms", "testimonials"]);
  });

  it("marks Home active only on /dashboard", () => {
    expect(isActive("/dashboard", "/dashboard")).toBe(true);
    expect(isActive("/dashboard", "/dashboard/")).toBe(true);
    expect(isActive("/dashboard", "/dashboard/forms")).toBe(false);
  });

  it("marks a tool active on its own pages only", () => {
    expect(isActive("/dashboard/forms", "/dashboard/forms")).toBe(true);
    expect(isActive("/dashboard/forms", "/dashboard/forms/abc")).toBe(true);
    expect(isActive("/dashboard/forms", "/dashboard/formsx")).toBe(false);
    expect(isActive("/dashboard/forms", "/dashboard/feedback")).toBe(false);
  });

  it("names the top bar from the page's item; nothing on Home or an unknown path", () => {
    expect(titleFor("/dashboard/forms")?.title).toBe("Magpie Forms");
    expect(titleFor("/dashboard/forms/")?.title).toBe("Magpie Forms");
    expect(titleFor("/dashboard/feedback")?.title).toBe("Owl Board");
    expect(titleFor("/dashboard/testimonials")?.title).toBe("Parrot Wall");
    expect(titleFor("/dashboard/projects/abc")?.title).toBe("Projects");
    expect(titleFor("/dashboard/settings")?.title).toBe("Settings");
    expect(titleFor("/dashboard")).toBeUndefined();
    expect(titleFor("/dashboard/")).toBeUndefined();
    expect(titleFor("/dashboard/nothing")).toBeUndefined();
    expect(titleFor("/dashboard/formsx")).toBeUndefined();
  });

  it("uses plain names in the sidebar and bird names as tool titles", () => {
    expect(navItems.map((i) => i.label)).toEqual([
      "Home",
      "Forms",
      "Feedback",
      "Testimonials",
      "Projects",
      "Settings",
    ]);
    expect(navItems.filter((i) => i.tool).map((i) => i.title)).toEqual([
      "Magpie Forms",
      "Owl Board",
      "Parrot Wall",
    ]);
  });
});

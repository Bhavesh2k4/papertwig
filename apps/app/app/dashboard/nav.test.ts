import { describe, expect, it } from "vitest";
import { isActive, navItems } from "./nav.ts";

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
});

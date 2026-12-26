import { describe, expect, it } from "vitest";
import {
  arrangeProjects,
  crumbsFor,
  isActive,
  meterLevel,
  parseRecent,
  projectHref,
  projectPages,
  projectRoute,
  recentCookie,
} from "./nav.ts";

const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: id(i + 1) }));
const ids = (g: { items: { id: string }[] }[]) => g.map((x) => x.items.map((p) => p.id));

describe("project routes", () => {
  it("reads the project and page from a path", () => {
    expect(projectRoute("/dashboard/projects/acme")?.page.label).toBe("Overview");
    expect(projectRoute("/dashboard/projects/acme/")?.slug).toBe("acme");
    expect(projectRoute("/dashboard/projects/acme/forms")?.page.title).toBe("Pitcher Forms");
    expect(projectRoute("/dashboard/projects/acme/settings")?.page.label).toBe("Settings");
    expect(projectRoute("/dashboard/projects")).toBeNull();
    expect(projectRoute("/dashboard/projects/acme/nothing")).toBeNull();
    expect(projectRoute("/dashboard/forms")).toBeNull();
  });

  it("uses plain names on the tabs and plant names as tool titles", () => {
    expect(projectPages.map((p) => p.label)).toEqual([
      "Overview",
      "Forms",
      "Feedback",
      "Testimonials",
      "Settings",
    ]);
    expect(projectPages.filter((p) => p.tool).map((p) => p.title)).toEqual([
      "Pitcher Forms",
      "Acorn Feedback",
      "Dandelion Testimonials",
    ]);
    expect(projectHref("acme", "/forms")).toBe("/dashboard/projects/acme/forms");
  });

  it("marks an item active on its own pages only", () => {
    expect(isActive("/dashboard/settings", "/dashboard/settings/plan")).toBe(true);
    expect(isActive("/dashboard/settings", "/dashboard/settingsx")).toBe(false);
  });

  it("builds the breadcrumb", () => {
    const projects = [{ slug: "acme", name: "Acme" }];
    expect(crumbsFor("/dashboard/projects/acme/forms", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      { label: "Pitcher Forms", tool: "forms" },
    ]);
    expect(crumbsFor("/dashboard/projects/acme/settings", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      { label: "Project settings" },
    ]);
    expect(
      crumbsFor("/dashboard/projects/acme/feedback/0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b", projects),
    ).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      { label: "Acorn Feedback", href: "/dashboard/projects/acme/feedback", tool: "feedback" },
      { label: "Idea" },
    ]);
    expect(crumbsFor("/dashboard/projects/acme/feedback/changelog/new", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      {
        label: "Acorn Feedback",
        href: "/dashboard/projects/acme/feedback?tab=changelog",
        tool: "feedback",
      },
      { label: "Changelog post" },
    ]);
    const testimonials = {
      label: "Dandelion Testimonials",
      href: "/dashboard/projects/acme/testimonials",
      tool: "testimonials",
    };
    expect(crumbsFor("/dashboard/projects/acme/testimonials/collect", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      testimonials,
      { label: "Collect" },
    ]);
    expect(crumbsFor("/dashboard/projects/acme/testimonials/walls", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      testimonials,
      { label: "Walls" },
    ]);
    expect(crumbsFor("/dashboard/projects/acme/testimonials/walls/new", projects)).toEqual([
      { label: "Acme", href: "/dashboard/projects/acme" },
      testimonials,
      { label: "Walls", href: "/dashboard/projects/acme/testimonials/walls" },
      { label: "New wall" },
    ]);
    expect(
      crumbsFor(`/dashboard/projects/acme/testimonials/walls/${id(1)}`, projects).at(-1),
    ).toEqual({ label: "Wall" });
    expect(crumbsFor("/dashboard/projects/other", projects)).toEqual([]);
    expect(crumbsFor("/dashboard/projects", projects)).toEqual([{ label: "All projects" }]);
    expect(crumbsFor("/dashboard/settings/webhooks", projects)).toEqual([{ label: "Settings" }]);
    expect(crumbsFor("/dashboard/account", projects)).toEqual([{ label: "Account" }]);
  });
});

describe("recent projects cookie", () => {
  it("keeps well-formed ids once, newest first, and drops the rest", () => {
    expect(parseRecent(undefined)).toEqual([]);
    expect(parseRecent(`${id(2)},nope,${id(1)},${id(2)}`)).toEqual([id(2), id(1)]);
    expect(parseRecent(encodeURIComponent(`${id(3)},${id(4)}`))).toEqual([id(3), id(4)]);
  });

  it("moves an opened project to the front and keeps ten", () => {
    const list = Array.from({ length: 10 }, (_, i) => id(i + 1));
    const cookie = recentCookie(list, id(5));
    const value = cookie.split(";")[0]?.split("=")[1];
    const parsed = parseRecent(value);
    expect(parsed[0]).toBe(id(5));
    expect(parsed).toHaveLength(10);
    expect(new Set(parsed).size).toBe(10);
    expect(cookie).toContain("Path=/dashboard");
  });
});

describe("arrangeProjects", () => {
  it("lists every project in one list when they fit, starred first", () => {
    const r = arrangeProjects(many(3), { starred: [id(3)], recent: [id(2)] });
    expect(r.more).toBe(0);
    expect(r.groups.map((g) => g.label)).toEqual([null]);
    expect(ids(r.groups)).toEqual([[id(3), id(2), id(1)]]);
  });

  it("past the cap: Starred, then Recent, and counts the rest", () => {
    const r = arrangeProjects(many(50), {
      starred: [id(10), id(20)],
      recent: [id(7), id(10), id(8)],
      currentId: id(7),
    });
    expect(r.groups.map((g) => g.label)).toEqual(["Starred", "Recent"]);
    // Recent holds only projects opened here; nothing fills it up.
    expect(ids(r.groups)).toEqual([
      [id(10), id(20)],
      [id(7), id(8)],
    ]);
    expect(r.more).toBe(46);
  });

  it("always lists the current project, even with many stars", () => {
    const stars = Array.from({ length: 8 }, (_, i) => id(i + 1));
    const r = arrangeProjects(many(50), { starred: stars, recent: [], currentId: id(40) });
    expect(ids(r.groups)).toEqual([stars.slice(0, 4), [id(40)]]);
    expect(r.more).toBe(45);
  });

  it("ignores stars and recent ids of projects that are gone", () => {
    const r = arrangeProjects(many(2), { starred: [id(9)], recent: [id(8)] });
    expect(ids(r.groups)).toEqual([[id(1), id(2)]]);
  });
});

describe("meterLevel", () => {
  it("warns from 70% and is over at the limit", () => {
    expect(meterLevel(0, 1000)).toBe("ok");
    expect(meterLevel(699, 1000)).toBe("ok");
    expect(meterLevel(700, 1000)).toBe("warn");
    expect(meterLevel(999, 1000)).toBe("warn");
    expect(meterLevel(1000, 1000)).toBe("over");
    expect(meterLevel(1500, 1000)).toBe("over");
  });
});

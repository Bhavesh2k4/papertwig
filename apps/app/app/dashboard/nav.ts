import type { ToolName } from "@papertwig/ui/marks";

// Dashboard navigation. Everything a project holds lives under its address:
// /dashboard/projects/<slug> (Overview), /forms, /feedback, /testimonials and /settings.
// Plain names on the top bar's tabs (`label`), plant names in page headings and browser tab
// titles (`title`); plain words in the routes (AGENTS.md, DECISIONS 2026-12-12).

export const PROJECTS_HREF = "/dashboard/projects";
export const SETTINGS_HREF = "/dashboard/settings";
export const ACCOUNT_HREF = "/dashboard/account";

export type ProjectPage = {
  /** The tab's name. */
  label: string;
  /** The page's name: breadcrumb, heading and tab title. */
  title: string;
  /** After the project's address; "" is its Overview. */
  path: "" | "/forms" | "/feedback" | "/testimonials" | "/settings";
  tool?: ToolName;
};

export const projectPages: ProjectPage[] = [
  { label: "Overview", title: "Overview", path: "" },
  { label: "Forms", title: "Pitcher Forms", path: "/forms", tool: "forms" },
  { label: "Feedback", title: "Acorn Feedback", path: "/feedback", tool: "feedback" },
  {
    label: "Testimonials",
    title: "Dandelion Testimonials",
    path: "/testimonials",
    tool: "testimonials",
  },
  { label: "Settings", title: "Project settings", path: "/settings" },
];

export function projectHref(slug: string, path: ProjectPage["path"] = ""): string {
  return `${PROJECTS_HREF}/${slug}${path}`;
}

const clean = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

/** The project address and page a path is on, or null off project pages. */
export function projectRoute(
  pathname: string,
): { slug: string; page: ProjectPage; below: string | null } | null {
  const m = /^\/dashboard\/projects\/([a-z0-9-]+)(\/[a-z]+)?(\/.*)?$/.exec(clean(pathname));
  if (!m?.[1]) return null;
  const page = projectPages.find((p) => p.path === (m[2] ?? ""));
  return page ? { slug: m[1], page, below: m[3] ?? null } : null;
}

/** Every other item also matches the pages below it. */
export function isActive(href: string, pathname: string): boolean {
  const path = clean(pathname);
  return path === href || path.startsWith(`${href}/`);
}

export type Crumb = { label: string; href?: string; tool?: ToolName };

/**
 * Where a page is. On a project page: the project, then the page (a plant name for a tool).
 * Elsewhere: the page's own name. The last one is the current page, the top bar's title.
 */
export function crumbsFor(pathname: string, projects: { slug: string; name: string }[]): Crumb[] {
  const route = projectRoute(pathname);
  if (route) {
    const project = projects.find((p) => p.slug === route.slug);
    if (!project) return [];
    const { title, tool, path } = route.page;
    // One idea's page (Feedback slice 3) or changelog post (slice 6): its board's page,
    // or its Changelog tab, is a step back.
    if (route.below && path === "/feedback") {
      const post = route.below.startsWith("/changelog/");
      const back = projectHref(project.slug, path);
      return [
        { label: project.name, href: projectHref(project.slug) },
        { label: title, href: post ? `${back}?tab=changelog` : back, tool },
        { label: post ? "Changelog post" : "Idea" },
      ];
    }
    if (route.below === "/collect" && path === "/testimonials") {
      return [
        { label: project.name, href: projectHref(project.slug) },
        { label: title, href: projectHref(project.slug, path), tool },
        { label: "Collect" },
      ];
    }
    // Testimonial walls (Phase 8 slice 7): the list, then one wall, below Testimonials.
    if (route.below?.startsWith("/walls") && path === "/testimonials") {
      const walls = `${projectHref(project.slug, path)}/walls`;
      const one = route.below !== "/walls";
      return [
        { label: project.name, href: projectHref(project.slug) },
        { label: title, href: projectHref(project.slug, path), tool },
        one ? { label: "Walls", href: walls } : { label: "Walls" },
        ...(one ? [{ label: route.below === "/walls/new" ? "New wall" : "Wall" }] : []),
      ];
    }
    return [
      { label: project.name, href: projectHref(project.slug) },
      tool ? { label: title, tool } : { label: title },
    ];
  }
  const path = clean(pathname);
  if (path === PROJECTS_HREF) return [{ label: "All projects" }];
  if (isActive(SETTINGS_HREF, path)) return [{ label: "Settings" }];
  if (isActive(ACCOUNT_HREF, path)) return [{ label: "Account" }];
  return [];
}

// --- Projects in the sidebar --------------------------------------------------------

export const RECENT_COOKIE = "recent_projects";
const RECENT_KEEP = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Project ids from the cookie, most recent first; anything odd is dropped. */
export function parseRecent(value: string | undefined): string[] {
  if (!value) return [];
  const ids = decodeURIComponent(value)
    .split(",")
    .filter((id) => UUID.test(id));
  return [...new Set(ids)].slice(0, RECENT_KEEP);
}

/** The cookie after opening `id`: it moves to the front. */
export function recentCookie(current: string[], id: string): string {
  const ids = [id, ...current.filter((x) => x !== id)].slice(0, RECENT_KEEP);
  return `${RECENT_COOKIE}=${encodeURIComponent(ids.join(","))}; Path=/dashboard; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
}

export type ProjectGroup<P> = { label: "Starred" | "Recent" | null; items: P[] };

/**
 * Which projects the sidebar lists. Up to `max` fit in one unlabelled list: starred, then
 * opened most recently, then the rest as created. Past that: Starred, then Recent (only
 * projects this browser opened) up to `max` together, and `more` counts the rest. The
 * current project is always listed.
 */
export function arrangeProjects<P extends { id: string }>(
  projects: P[],
  {
    starred,
    recent,
    currentId,
    max = 5,
  }: {
    starred: string[];
    recent: string[];
    currentId?: string;
    max?: number;
  },
): { groups: ProjectGroup<P>[]; more: number } {
  const byId = new Map(projects.map((p) => [p.id, p]));
  const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const stars = pick([...new Set(starred)]);
  const starSet = new Set(stars.map((p) => p.id));
  // Opened most recently first (the current one leads), then the rest as created.
  const order = pick([...new Set([...(currentId ? [currentId] : []), ...recent])]);
  const seen = new Set(order.map((p) => p.id));
  const rest = [...order, ...projects.filter((p) => !seen.has(p.id))].filter(
    (p) => !starSet.has(p.id),
  );

  if (projects.length <= max) {
    return { groups: [{ label: null, items: [...stars, ...rest] }], more: 0 };
  }
  // Keep a place for the current project when it is not starred.
  const currentUnstarred =
    currentId !== undefined && byId.has(currentId) && !starSet.has(currentId);
  const shownStars = stars.slice(0, currentUnstarred ? max - 1 : max);
  const opened = rest.filter((p) => seen.has(p.id));
  const shownRest = opened.slice(0, max - shownStars.length);
  const groups: ProjectGroup<P>[] = [];
  if (shownStars.length > 0) groups.push({ label: "Starred", items: shownStars });
  if (shownRest.length > 0) groups.push({ label: "Recent", items: shownRest });
  return { groups, more: projects.length - shownStars.length - shownRest.length };
}

/** Responses meter colour: calm, then a warning from 70%, then over the month's limit. */
export function meterLevel(used: number, limit: number): "ok" | "warn" | "over" {
  if (limit <= 0 || used >= limit) return "over";
  return used / limit >= 0.7 ? "warn" : "ok";
}

/** Ids of the links that open a new row or card (create-in-place.tsx), for focus afterwards. */
export const NEW_FORM_LINK = "new-form";
export const NEW_PROJECT_LINK = "new-project";

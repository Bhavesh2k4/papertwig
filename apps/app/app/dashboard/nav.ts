import type { ToolName } from "@papertwig/ui/marks";

// Dashboard navigation. Plain names in the sidebar (`label`), bird names in the top bar,
// on Home and in tab titles (`title`); plain words in the routes (AGENTS.md, DECISIONS
// 2026-12-12). The sidebar and Home are built from these arrays: adding a tool adds one
// row to each.
export type NavItem = {
  /** The sidebar's name. */
  label: string;
  /** The page's name: the top bar's heading and the tab title. */
  title: string;
  href: string;
  /** The tool this item opens; its tile takes the tool's tint. */
  tool?: ToolName;
  /** One line under the tool's name (the tool's page header). */
  description?: string;
};

export const homeItem: NavItem = { label: "Home", title: "Home", href: "/dashboard" };

export const toolItems: (NavItem & { tool: ToolName })[] = [
  {
    label: "Forms",
    title: "Magpie Forms",
    href: "/dashboard/forms",
    tool: "forms",
    description: "Forms and waitlists.",
  },
  {
    label: "Feedback",
    title: "Owl Board",
    href: "/dashboard/feedback",
    tool: "feedback",
    description: "Ideas, roadmap and changelog.",
  },
  {
    label: "Testimonials",
    title: "Parrot Wall",
    href: "/dashboard/testimonials",
    tool: "testimonials",
    description: "Testimonials on a wall.",
  },
];

export const projectsItem: NavItem = {
  label: "Projects",
  title: "Projects",
  href: "/dashboard/projects",
};

export const settingsItem: NavItem = {
  label: "Settings",
  title: "Settings",
  href: "/dashboard/settings",
};

export const navItems: NavItem[] = [homeItem, ...toolItems, projectsItem, settingsItem];

/** Home matches only itself; every other item also matches the pages below it. */
export function isActive(href: string, pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (href === homeItem.href) return path === href;
  return path === href || path.startsWith(`${href}/`);
}

/**
 * The item whose name heads the top bar on `pathname`. None on Home (its greeting is the
 * heading) and none on a path no item owns.
 */
export function titleFor(pathname: string): NavItem | undefined {
  return navItems.find((item) => item !== homeItem && isActive(item.href, pathname));
}

import type { ToolName } from "@papertwig/ui/marks";

// Dashboard navigation. Bird names in the labels, plain words in the routes (AGENTS.md).
// The sidebar and Home are built from these arrays: adding a tool adds one row to each.
export type NavItem = {
  label: string;
  href: string;
  /** The tool this item opens; its tile takes the tool's tint. */
  tool?: ToolName;
  /** One line under the tool's name (the tool's page header). */
  description?: string;
};

export const homeItem: NavItem = { label: "Home", href: "/dashboard" };

export const toolItems: (NavItem & { tool: ToolName })[] = [
  {
    label: "Magpie Forms",
    href: "/dashboard/forms",
    tool: "forms",
    description: "Forms and waitlists.",
  },
  {
    label: "Owl Board",
    href: "/dashboard/feedback",
    tool: "feedback",
    description: "Ideas, roadmap and changelog.",
  },
  {
    label: "Parrot Wall",
    href: "/dashboard/testimonials",
    tool: "testimonials",
    description: "Testimonials on a wall.",
  },
];

export const projectsItem: NavItem = { label: "Projects", href: "/dashboard/projects" };

export const settingsItem: NavItem = { label: "Settings", href: "/dashboard/settings" };

export const navItems: NavItem[] = [homeItem, ...toolItems, projectsItem, settingsItem];

/** Home matches only itself; every other item also matches the pages below it. */
export function isActive(href: string, pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (href === homeItem.href) return path === href;
  return path === href || path.startsWith(`${href}/`);
}

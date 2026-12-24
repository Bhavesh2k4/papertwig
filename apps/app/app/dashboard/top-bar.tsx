"use client";

import { SidebarTrigger, useSidebar } from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import { PlantMark, plantOfTool, SettingsMark } from "@papertwig/ui/marks";
import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useRef } from "react";
import { focusFirst, type ShellProject } from "./app-sidebar";
import {
  type Crumb,
  crumbsFor,
  type ProjectPage,
  projectHref,
  projectPages,
  projectRoute,
} from "./nav";
import { swatch } from "./swatch";

type Projects = ShellProject[];

// The layout loads the projects once; each page's top bar reads them for the project's name
// and its pages.
const ProjectsContext = createContext<Projects>([]);

export function TopBarProvider({
  projects,
  children,
}: {
  projects: Projects;
  children: ReactNode;
}) {
  return <ProjectsContext.Provider value={projects}>{children}</ProjectsContext.Provider>;
}

const number = new Intl.NumberFormat("en-GB");

/** The open project's pages, as tabs in the bar's frame (owner's pick, Phase 10). */
function ProjectTabs({ project, page }: { project: ShellProject; page: ProjectPage }) {
  const current = useRef<HTMLAnchorElement>(null);
  // On a phone the row scrolls sideways: keep the open page's tab in view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: again for each page opened
  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [page.path]);
  return (
    <div className="border-b border-border">
      <nav
        aria-label={`${project.name} pages`}
        className="mx-[11px] overflow-x-auto [scrollbar-width:none]"
      >
        <ul className="flex h-12 w-max">
          {projectPages.map((p) => {
            const here = p.path === page.path;
            return (
              <li key={p.path} className="flex border-r border-border">
                <Link
                  ref={here ? current : undefined}
                  href={projectHref(project.slug, p.path)}
                  aria-current={here ? "page" : undefined}
                  className="flex items-center gap-2 px-5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors duration-150 hover:bg-foreground/4 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring focus-visible:outline-solid aria-[current=page]:bg-card aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
                >
                  {p.tool ? <PlantMark plant={plantOfTool[p.tool]} size={18} /> : null}
                  {p.path === "/settings" ? <SettingsMark size={18} /> : null}
                  {p.label}
                  {p.path === "/forms" && project.forms > 0 ? (
                    <span className="text-xs font-normal text-subtle-foreground tabular-nums">
                      {number.format(project.forms)}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** The pages above the open one, as quiet links beside its title. */
function Trail({ crumbs }: { crumbs: Crumb[] }) {
  if (crumbs.length === 0) return null;
  return (
    // A phone has room only for the step back from a page below a tool's (an idea, a wall).
    <nav aria-label="Breadcrumb" className={cn("min-w-0", crumbs.length === 1 && "max-sm:hidden")}>
      <ol className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        {crumbs.map((c, i) => (
          <li
            key={c.label}
            className={cn(
              "flex min-w-0 items-center gap-2",
              i < crumbs.length - 1 && "max-sm:hidden",
            )}
          >
            {i > 0 ? (
              <span aria-hidden="true" className="text-subtle-foreground max-sm:hidden">
                /
              </span>
            ) : null}
            {c.href ? (
              <Link
                href={c.href}
                className="focus-control truncate rounded-sm underline-offset-4 hover:text-foreground hover:underline"
              >
                {c.label}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * Sticky bar above every dashboard page, drawn by the page itself (PageFrame) so it can hold
 * the page's actions on the right. On the left the page's one h1 (the body repeats no title;
 * owner, 2026-12-15), a project's Overview by the project's square and name, as in the sidebar, and the pages above
 * it. Two
 * lines down its sides and one across, level with the sidebar's first, frame it. In a project
 * its pages are tabs below, and only they stay when the page scrolls. The sidebar button is
 * inside the sidebar; this bar shows one only when the sidebar is hidden on desktop, or is
 * off-screen under 1024px.
 */
export function TopBar({ actions }: { actions?: ReactNode }) {
  const pathname = usePathname();
  const projects = useContext(ProjectsContext);
  const crumbs = crumbsFor(pathname, projects);
  const route = projectRoute(pathname);
  const project = projects.find((p) => p.slug === route?.slug);
  const overview = project && route?.page.path === "";
  const tool = project ? route?.page.tool : undefined;
  const { isMobile, state } = useSidebar();
  const trigger = isMobile || state === "collapsed";
  return (
    <div
      className={cn(
        "sticky z-10 shrink-0 bg-background before:pointer-events-none before:absolute before:inset-x-2.5 before:inset-y-0 before:border-x before:border-border",
        project ? "-top-17" : "top-0",
      )}
    >
      <div className="flex h-[4.3125rem] items-center gap-3 border-b border-border px-6">
        {trigger ? (
          <SidebarTrigger
            data-sidebar-show=""
            className="-ml-2"
            label={isMobile ? "Open menu" : "Show sidebar"}
            // Back in the sidebar's own button, as this one goes away.
            onClick={() => {
              if (!isMobile) requestAnimationFrame(() => focusFirst("[data-sidebar-hide]"));
            }}
          >
            {isMobile ? <MenuIcon /> : undefined}
          </SidebarTrigger>
        ) : null}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {tool ? <PlantMark plant={plantOfTool[tool]} size={24} /> : null}
          {overview ? (
            <span aria-hidden className={cn("size-3 shrink-0 rounded-[3px]", swatch(project.id))} />
          ) : null}
          {crumbs.length > 0 ? (
            // A project's name is the owner's own words: only its first letter is shown as a
            // capital, the stored name stays as typed.
            <h1
              className={cn(
                "truncate text-base font-semibold tracking-[-0.01em]",
                overview && "first-letter:uppercase",
              )}
            >
              {overview ? project.name : crumbs.at(-1)?.label}
            </h1>
          ) : null}
          {overview ? null : <Trail crumbs={crumbs.slice(0, -1)} />}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {route && project ? <ProjectTabs project={project} page={route.page} /> : null}
    </div>
  );
}

"use client";

import { SidebarTrigger, useSidebar } from "@papertwig/ui/components/sidebar";
import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, Fragment, type ReactNode, useContext } from "react";
import { focusFirst } from "./app-sidebar";
import { crumbsFor } from "./nav";
import { ToolTile } from "./tool-tile";

type Projects = { slug: string; name: string }[];

// The layout loads the projects once; each page's top bar reads them for the project's name.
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

/**
 * Sticky bar above every dashboard page, drawn by the page itself (PageFrame) so it can hold
 * the page's actions on the right. On the left, where you are ("Acme / Pitcher Forms"): the
 * last crumb is the page's one h1; the body repeats no title (owner, 2026-12-15). The
 * sidebar button is inside the sidebar; this bar shows one only when the sidebar is hidden
 * on desktop, or is off-screen under 1024px.
 */
export function TopBar({ actions }: { actions?: ReactNode }) {
  const crumbs = crumbsFor(usePathname(), useContext(ProjectsContext));
  const { isMobile, state } = useSidebar();
  const trigger = isMobile || state === "collapsed";
  return (
    <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-4 md:px-6">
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
      {crumbs.length > 0 ? (
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-2 text-sm">
            {crumbs.map((c, i) => {
              const last = i === crumbs.length - 1;
              return (
                <Fragment key={c.label}>
                  {i > 0 ? (
                    <li aria-hidden="true" className="text-subtle-foreground">
                      /
                    </li>
                  ) : null}
                  <li className={last ? "flex min-w-0 shrink-0 items-center" : "min-w-0 truncate"}>
                    {c.href && !last ? (
                      <Link
                        href={c.href}
                        className="rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {c.label}
                      </Link>
                    ) : (
                      <h1
                        aria-current={last ? "page" : undefined}
                        className="flex items-center gap-2 text-[0.9375rem] font-semibold"
                      >
                        {c.tool ? <ToolTile tool={c.tool} /> : null}
                        {c.label}
                      </h1>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      ) : (
        <div className="flex-1" />
      )}
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

"use client";

import { SidebarTrigger, useSidebar } from "@papertwig/ui/components/sidebar";
import { MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { crumbsFor } from "./nav";

// Sticky bar above every dashboard page: the sidebar button, then where you are ("Acme /
// Magpie Forms"). Each page's own header holds its h1 and its actions.
export function TopBar({ projects }: { projects: { slug: string; name: string }[] }) {
  const crumbs = crumbsFor(usePathname(), projects);
  const { isMobile, state } = useSidebar();
  const label = isMobile ? "Open menu" : state === "expanded" ? "Hide sidebar" : "Show sidebar";
  return (
    <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-4 md:px-6">
      <SidebarTrigger className="-ml-2" label={label}>
        {isMobile ? <MenuIcon /> : undefined}
      </SidebarTrigger>
      {crumbs.length > 0 ? (
        <nav aria-label="Breadcrumb" className="min-w-0">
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
                  <li className={last ? "shrink-0" : "min-w-0 truncate"}>
                    {c.href && !last ? (
                      <Link
                        href={c.href}
                        className="rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {c.label}
                      </Link>
                    ) : (
                      <span aria-current={last ? "page" : undefined} className="font-medium">
                        {c.label}
                      </span>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      ) : null}
    </div>
  );
}

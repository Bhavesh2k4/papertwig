"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { SidebarTrigger } from "@papertwig/ui/components/sidebar";
import { FolderIcon, MenuIcon, PlusIcon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { projectsItem, titleFor, toolItems } from "./nav";
import { ToolTile } from "./tool-tile";

const forms = toolItems.find((t) => t.tool === "forms");

// Sticky bar above every dashboard page: the menu button on phones, the page's name (its
// one h1: the tool's bird name, or Projects, Settings), then "New". Home has no name here,
// its greeting is the heading. Search and the project switcher in the design wait for
// their features (DECISIONS).
export function TopBar() {
  const router = useRouter();
  const page = titleFor(usePathname());
  return (
    <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4 md:px-6">
      <SidebarTrigger className="-ml-2 md:hidden" label="Open menu">
        <MenuIcon />
      </SidebarTrigger>
      {page ? (
        <div className="flex min-w-0 items-center gap-2.5">
          {page.tool ? <ToolTile tool={page.tool} size="md" /> : null}
          <h1 className="truncate font-display text-lg leading-none font-extrabold tracking-[-0.03em]">
            {page.title}
          </h1>
        </div>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" className="ml-auto" />}>
          <PlusIcon aria-hidden strokeWidth={2.2} />
          <span className="max-sm:sr-only">New</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          {forms ? (
            <DropdownMenuItem onClick={() => router.push(`${forms.href}?new=1`)}>
              <ToolTile tool="forms" />
              Form
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onClick={() => router.push(`${projectsItem.href}?new=1`)}>
            <FolderIcon aria-hidden />
            Project
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

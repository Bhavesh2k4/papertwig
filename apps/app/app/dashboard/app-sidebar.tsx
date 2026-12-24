"use client";

import type { PlanKey } from "@papertwig/core";
import { Progress } from "@papertwig/ui/components/progress";
import { Sidebar, SidebarTrigger, useSidebar } from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import { Logo } from "@papertwig/ui/marks";
import { LayoutGridIcon, PlusIcon, SearchIcon, StarIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { starProjectAction } from "./(app)/projects/actions";
import { AccountMenu } from "./account-menu";
import {
  arrangeProjects,
  meterLevel,
  PROJECTS_HREF,
  parseRecent,
  projectHref,
  projectRoute,
  RECENT_COOKIE,
  recentCookie,
} from "./nav";
import { useSearch } from "./search-palette";
import { rowHover } from "./sidebar-styles";
import { UpgradeButton } from "./upgrade-button";
import { WorkspaceMenu } from "./workspace-menu";

export type ShellProject = {
  id: string;
  name: string;
  slug: string;
  /** Forms in the project, beside its Forms tab. */
  forms: number;
};

export type ShellData = {
  user: { name: string; email: string; avatar: string };
  /** `avatar`: a DiceBear Sprouts data URI from lib/avatar.ts. */
  workspace: {
    id: string;
    name: string;
    plan: PlanKey;
    planName: string;
    avatar: string;
    /** core canManageWorkspace: plan links and Invite show only for the owner. */
    owner: boolean;
    /** How many people are in it, owner included. */
    people: number;
  };
  /** Every workspace this person belongs to, for the switcher; not `owner` shows "Member". */
  workspaces: { id: string; name: string; avatar: string; owner: boolean; open: boolean }[];
  /** Why "New workspace" cannot make one (the plan's limit), or null while it can. */
  newWorkspaceBlocked: string | null;
  /** Inbox responses this calendar month against the plan's limit. */
  responses: { used: number; limit: number };
  projects: ShellProject[];
  /** Ids this person starred. */
  starred: string[];
  /** Ids opened most recently first, from the cookie. */
  recent: string[];
};

const number = new Intl.NumberFormat("en-GB");

function readRecent(): string[] {
  const pair = document.cookie.split("; ").find((c) => c.startsWith(`${RECENT_COOKIE}=`));
  return parseRecent(pair?.slice(RECENT_COOKIE.length + 1));
}

export function focusFirst(selector: string) {
  document.querySelector<HTMLElement>(selector)?.focus();
}

// A small square of colour per project, from its id, so it stays when the name changes.
const SWATCHES = ["bg-blue-400", "bg-yellow-200", "bg-pink-300", "bg-orange-400"];

export function swatch(id: string): string | undefined {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SWATCHES[h % SWATCHES.length];
}

const row = "flex h-9 items-center gap-2.5 px-2.5 text-sm pointer-coarse:h-11";
const quiet = "text-muted-foreground hover:text-foreground";

function ProjectRow({
  project,
  here,
  starred,
  onStar,
}: {
  project: ShellProject;
  here: boolean;
  starred: boolean;
  onStar: () => void;
}) {
  const { closeOverlays } = useSidebar();
  return (
    <li
      className={cn(
        "group/row flex items-center transition-colors duration-150",
        here ? "bg-foreground/14" : "hover:bg-foreground/10",
      )}
    >
      <Link
        href={projectHref(project.slug)}
        onClick={closeOverlays}
        title={project.name}
        aria-current={here ? "true" : undefined}
        className={cn(
          row,
          "focus-control min-w-0 flex-1 rounded-sm pr-1",
          here ? "font-semibold" : "text-muted-foreground group-hover/row:text-foreground",
        )}
      >
        <span aria-hidden className={cn("mx-[3px] size-2.5 rounded-[2px]", swatch(project.id))} />
        <span className="truncate">{project.name}</span>
      </Link>
      <button
        type="button"
        onClick={onStar}
        aria-pressed={starred}
        aria-label={`Star ${project.name}`}
        className={cn(
          "focus-control mr-1 inline-flex size-7 shrink-0 items-center justify-center rounded-sm transition-opacity focus-visible:opacity-100 pointer-coarse:size-11",
          starred
            ? "opacity-100"
            : "opacity-0 group-hover/row:opacity-100 pointer-coarse:opacity-100",
        )}
      >
        <StarIcon
          aria-hidden
          className={cn(
            "size-3.5",
            starred ? "fill-yellow-400 text-yellow-400" : "text-subtle-foreground",
          )}
        />
      </button>
    </li>
  );
}

function Projects({ data }: { data: ShellData }) {
  const pathname = usePathname();
  const { closeOverlays } = useSidebar();
  const [stars, setStars] = useState(data.starred);
  const [recent, setRecent] = useState(data.recent);
  const [, startTransition] = useTransition();
  useEffect(() => setStars(data.starred), [data.starred]);

  const current = data.projects.find((p) => p.slug === projectRoute(pathname)?.slug);
  // Opening a project puts it first in this browser's recent list.
  useEffect(() => {
    if (!current) return;
    // biome-ignore lint/suspicious/noDocumentCookie: one non-sensitive UI list, as the sidebar state
    document.cookie = recentCookie(readRecent(), current.id);
    setRecent(readRecent());
  }, [current]);

  const { groups } = arrangeProjects(data.projects, {
    starred: stars,
    recent,
    currentId: current?.id,
  });

  const toggleStar = (id: string) => {
    const on = !stars.includes(id);
    setStars((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
    startTransition(async () => {
      const r = await starProjectAction(id, on);
      if (!r.ok) setStars((s) => (on ? s.filter((x) => x !== id) : [...s, id]));
    });
  };

  return (
    <>
      <div className="ink-rule flex shrink-0 items-center justify-between pt-3 pr-3.5 pl-5">
        <h2 className="text-[0.8125rem] font-semibold">Projects</h2>
        <Link
          href={`${PROJECTS_HREF}?new=1`}
          onClick={closeOverlays}
          aria-label="New project"
          title="New project"
          className={cn(
            rowHover,
            quiet,
            "inline-flex size-7 items-center justify-center pointer-coarse:size-11",
          )}
        >
          <PlusIcon aria-hidden className="size-4" />
        </Link>
      </div>
      <nav aria-label="Projects" className="min-h-0 flex-1 overflow-y-auto px-2.5 pt-1 pb-3">
        {data.projects.length === 0 ? (
          <Link href={PROJECTS_HREF} onClick={closeOverlays} className={cn(rowHover, quiet, row)}>
            <PlusIcon aria-hidden className="size-4" />
            Create your first project
          </Link>
        ) : (
          groups.map((g) => (
            <div key={g.label ?? "all"}>
              {g.label ? (
                <h3 className="px-2.5 pt-2 pb-1 text-xs text-subtle-foreground">{g.label}</h3>
              ) : null}
              <ul className="grid gap-0.5">
                {g.items.map((p) => (
                  <ProjectRow
                    key={p.id}
                    project={p}
                    here={p.id === current?.id}
                    starred={stars.includes(p.id)}
                    onStar={() => toggleStar(p.id)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </nav>
    </>
  );
}

function Usage({ data }: { data: ShellData }) {
  const { closeOverlays } = useSidebar();
  const { used, limit } = data.responses;
  const level = meterLevel(used, limit);
  return (
    <div className="grid gap-2 px-2.5 pt-3.5 pb-3">
      <p className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
        <span className={cn("tabular-nums", level === "over" && "font-medium text-destructive")}>
          {number.format(used)} of {number.format(limit)} responses
        </span>
        {data.workspace.plan === "pro" ? null : (
          <UpgradeButton
            owner={data.workspace.owner}
            variant="link"
            onClick={closeOverlays}
            className="focus-control text-foreground underline decoration-foreground/40 underline-offset-3 hover:decoration-foreground"
          />
        )}
      </p>
      <Progress
        value={Math.min(100, (used / Math.max(1, limit)) * 100)}
        aria-label="Responses this month"
        getAriaValueText={() =>
          `${number.format(used)} of ${number.format(limit)}${level === "over" ? ", limit reached" : ""}`
        }
        className="[&_[data-slot=progress-track]]:h-0.5"
        indicatorClassName={cn(
          level === "ok" && "bg-foreground",
          level === "warn" && "bg-orange-400",
          level === "over" && "bg-destructive",
        )}
      />
      {level === "over" ? (
        <p className="text-xs text-destructive">This month’s responses are used up.</p>
      ) : null}
    </div>
  );
}

export function AppSidebar({ data }: { data: ShellData }) {
  const { open: openSearch } = useSearch();
  const { closeOverlays, isMobile } = useSidebar();
  const pathname = usePathname();
  const all = pathname === PROJECTS_HREF;
  // Opening or making a workspace lands on Projects by a redirect, not a link the sheet
  // closes for, so the phone's sheet closes when the open workspace changes.
  const openWorkspace = useRef(data.workspace.id);
  useEffect(() => {
    if (openWorkspace.current === data.workspace.id) return;
    openWorkspace.current = data.workspace.id;
    closeOverlays();
  }, [data.workspace.id, closeOverlays]);
  return (
    // Its own ink, not the page's stone (owner's pick, Phase 10), framed by sign-in's guide
    // lines. The open project's pages are tabs in the top bar.
    <Sidebar className="group-data-[side=left]:border-r-0">
      <div className="ink-panel ink-frame flex h-full min-h-0 flex-col bg-sidebar text-foreground">
        {/* The hide button's icon sits over the menu's arrows below it. */}
        <div className="flex h-17 shrink-0 items-center justify-between pt-1 pr-[13px] pl-5">
          <Link
            href={PROJECTS_HREF}
            onClick={closeOverlays}
            aria-label="Papertwig, all projects"
            className="focus-control rounded-sm"
          >
            <Logo size={23} />
          </Link>
          <SidebarTrigger
            data-sidebar-hide=""
            className="size-8 shrink-0 hover:bg-foreground/10 hover:text-foreground hover:aria-expanded:bg-foreground/10 pointer-coarse:size-11"
            label={isMobile ? "Close menu" : "Hide sidebar"}
            // On desktop this button slides away with the sidebar: focus goes to the top
            // bar's "Show sidebar" instead of being lost.
            onClick={() => {
              if (!isMobile) requestAnimationFrame(() => focusFirst("[data-sidebar-show]"));
            }}
          />
        </div>
        <div className="ink-rule shrink-0 px-2.5 pb-3">
          {/* Keyed by the open workspace: making or opening one starts the menu afresh, so
              the New workspace dialog does not stay open over the workspace it made. */}
          <WorkspaceMenu key={data.workspace.id} data={data} />
          <button
            type="button"
            onClick={() => {
              closeOverlays();
              openSearch();
            }}
            className={cn(rowHover, quiet, row, "w-full rounded-none")}
          >
            <SearchIcon aria-hidden className="size-4" />
            <span className="flex-1 text-left">Search</span>
            <kbd className="font-sans text-xs max-md:hidden">⌘K</kbd>
          </button>
          <Link
            href={PROJECTS_HREF}
            onClick={closeOverlays}
            aria-current={all ? "page" : undefined}
            className={cn(
              rowHover,
              row,
              "rounded-none",
              all ? "bg-foreground/14 font-semibold hover:bg-foreground/14" : quiet,
            )}
          >
            <LayoutGridIcon aria-hidden className="size-4" />
            <span className="flex-1">All projects</span>
            {data.projects.length > 0 ? (
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {number.format(data.projects.length)}
              </span>
            ) : null}
          </Link>
        </div>
        <Projects data={data} />
        <div className="ink-rule shrink-0 px-2.5 pb-2.5">
          <Usage data={data} />
          <AccountMenu user={data.user} />
        </div>
      </div>
    </Sidebar>
  );
}

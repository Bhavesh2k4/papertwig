"use client";

import type { PlanKey } from "@papertwig/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { Progress } from "@papertwig/ui/components/progress";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarTrigger,
  useSidebar,
} from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import { LogoMark } from "@papertwig/ui/marks";
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  GaugeIcon,
  LogOutIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  StarIcon,
  UserPlusIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { PolicyLinks } from "../site-footer";
import { starProjectAction } from "./(app)/projects/actions";
import { COMING_SOON, type ComingSoon, ComingSoonDialog } from "./coming-soon";
import {
  ACCOUNT_HREF,
  arrangeProjects,
  isActive,
  meterLevel,
  PROJECTS_HREF,
  parseRecent,
  projectHref,
  projectPages,
  projectRoute,
  RECENT_COOKIE,
  recentCookie,
  SETTINGS_HREF,
} from "./nav";
import { ProjectTile } from "./project-tile";
import { useSearch } from "./search-palette";
import { UpgradeButton } from "./upgrade-button";
import { UserAvatar } from "./user-avatar";

export type ShellProject = {
  id: string;
  name: string;
  slug: string;
  /** Forms in the project, beside "Forms". */
  forms: number;
};

export type ShellData = {
  user: { name: string; email: string; avatar: string };
  /** `avatar`: a DiceBear Sprouts data URI from lib/avatar.ts. */
  workspace: { name: string; plan: PlanKey; planName: string; avatar: string };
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

// Rows: an 8px-radius fill on hover; the current page is a white chip with an edge.
const rowHover =
  "outline-hidden transition-colors duration-150 hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring";

export function focusFirst(selector: string) {
  document.querySelector<HTMLElement>(selector)?.focus();
}

// The workspace's Sprouts picture. Decorative: its name is always written next to it.
function WorkspaceAvatar({ src, className }: { src: string; className: string }) {
  return <img src={src} alt="" className={cn("shrink-0 bg-muted", className)} />;
}

function WorkspaceMenu({ data }: { data: ShellData }) {
  const [soon, setSoon] = useState<ComingSoon | null>(null);
  const { closeOverlays } = useSidebar();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="sidebar-workspace"
          title={data.workspace.name}
          className={cn(
            "group/ws flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1 text-left data-popup-open:bg-foreground/5 pointer-coarse:h-11",
            rowHover,
          )}
        >
          {/* 24px with the mark's corner radius (14 of 64), so the two read as a pair. */}
          <WorkspaceAvatar src={data.workspace.avatar} className="size-6 rounded-[5px]" />
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">
            {data.workspace.name}
          </span>
          <span className="sr-only">, workspace menu</span>
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 shrink-0 text-subtle-foreground transition-transform group-data-popup-open/ws:rotate-180"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-62 p-1.5">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 pt-1.5 pb-2 font-normal text-subtle-foreground">
              {data.workspace.planName} plan · just you
            </DropdownMenuLabel>
            <DropdownMenuItem
              className="h-9 gap-2.5 px-2 text-[0.8125rem] font-semibold text-success"
              onClick={() => setSoon(COMING_SOON.invite)}
            >
              <UserPlusIcon aria-hidden className="text-success" />
              Invite people
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-9 gap-2.5 px-2 text-[0.8125rem] font-medium"
              render={<Link href={SETTINGS_HREF} onClick={closeOverlays} />}
            >
              <SettingsIcon aria-hidden />
              Workspace settings
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-9 gap-2.5 px-2 text-[0.8125rem] font-medium"
              render={<Link href={`${SETTINGS_HREF}/plan`} onClick={closeOverlays} />}
            >
              <GaugeIcon aria-hidden />
              Plan and usage
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-baseline justify-between px-2 pt-0.5 pb-1">
              Switch workspace
              <span className="text-[0.6875rem] font-normal text-subtle-foreground">1</span>
            </DropdownMenuLabel>
            {/* The one workspace there is; choosing it just closes the menu. */}
            <DropdownMenuItem className="h-9 gap-2.5 px-2 text-[0.8125rem] font-medium">
              <WorkspaceAvatar src={data.workspace.avatar} className="size-5 rounded-[5px]" />
              <span className="min-w-0 flex-1 truncate">{data.workspace.name}</span>
              <CheckIcon aria-label="Current" role="img" className="text-success" />
            </DropdownMenuItem>
            <DropdownMenuItem
              className="h-9 gap-2.5 px-2 text-[0.8125rem] font-medium text-muted-foreground"
              onClick={() => setSoon(COMING_SOON.workspace)}
            >
              <PlusIcon aria-hidden />
              New workspace
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ComingSoonDialog value={soon} onClose={() => setSoon(null)} />
    </>
  );
}

function ProjectRow({
  project,
  open,
  starred,
  onStar,
  pathname,
}: {
  project: ShellProject;
  open: boolean;
  starred: boolean;
  onStar: () => void;
  pathname: string;
}) {
  const { closeOverlays } = useSidebar();
  const route = projectRoute(pathname);
  const here = route?.slug === project.slug;
  return (
    <li>
      <div className="group/row flex items-center rounded-lg hover:bg-foreground/5">
        <Link
          href={projectHref(project.slug)}
          onClick={closeOverlays}
          title={project.name}
          className="flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-lg pr-1 pl-1.5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        >
          <ChevronRightIcon
            aria-hidden
            strokeWidth={2.6}
            className={cn(
              "size-3 shrink-0 text-subtle-foreground transition-transform",
              open && "rotate-90",
            )}
          />
          <ProjectTile id={project.id} name={project.name} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              here ? "font-semibold text-foreground" : "font-medium text-foreground/80",
            )}
          >
            {project.name}
          </span>
        </Link>
        <button
          type="button"
          onClick={onStar}
          aria-pressed={starred}
          aria-label={`Star ${project.name}`}
          className={cn(
            "mr-[3px] inline-flex size-7 shrink-0 items-center justify-center rounded-md outline-hidden transition-opacity focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring active:scale-90 pointer-coarse:size-11",
            starred
              ? "opacity-100"
              : "opacity-0 group-hover/row:opacity-100 pointer-coarse:opacity-100",
          )}
        >
          <StarIcon
            aria-hidden
            className={cn(
              "size-3.5",
              starred ? "fill-yellow-400 text-yellow-500" : "text-subtle-foreground",
            )}
          />
        </button>
      </div>
      {open ? (
        <ul className="mt-px mb-1.5 ml-[21px] grid gap-px border-l border-border pl-2.5">
          {projectPages.map((page) => {
            const current = here && route?.page.path === page.path;
            return (
              <li key={page.path}>
                <Link
                  href={projectHref(project.slug, page.path)}
                  onClick={closeOverlays}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex h-8 items-center rounded-[7px] px-2 text-[0.8125rem] pointer-coarse:h-10",
                    rowHover,
                    current
                      ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-border hover:bg-card"
                      : "font-medium text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="flex-1">{page.label}</span>
                  {page.path === "/forms" ? (
                    <span className="text-xs font-medium text-subtle-foreground tabular-nums">
                      {number.format(project.forms)}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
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

  // Off project pages the last project opened stays open, to find the way back.
  const openId = current?.id ?? recent.find((id) => data.projects.some((p) => p.id === id));
  const { groups, more } = arrangeProjects(data.projects, {
    starred: stars,
    recent,
    currentId: openId,
  });

  const toggleStar = (id: string) => {
    const on = !stars.includes(id);
    setStars((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
    startTransition(async () => {
      const r = await starProjectAction(id, on);
      if (!r.ok) setStars((s) => (on ? s.filter((x) => x !== id) : [...s, id]));
    });
  };

  const allActive = isActive(PROJECTS_HREF, pathname) && !current;
  return (
    <>
      <div className="flex items-center justify-between pt-5 pr-1.5 pb-1 pl-2.5">
        <h2 className="text-xs font-semibold text-muted-foreground">Projects</h2>
        <Link
          href={`${PROJECTS_HREF}?new=1`}
          onClick={closeOverlays}
          aria-label="New project"
          title="New project"
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-md text-subtle-foreground hover:text-foreground pointer-coarse:size-10",
            rowHover,
          )}
        >
          <PlusIcon aria-hidden className="size-[15px]" />
        </Link>
      </div>
      <nav aria-label="Projects" className="grid gap-px">
        {data.projects.length === 0 ? (
          <Link
            href={PROJECTS_HREF}
            onClick={closeOverlays}
            className={cn(
              "mx-0.5 mt-1 flex h-9 items-center gap-2 rounded-lg border border-dashed border-input px-2.5 text-[0.8125rem] font-medium text-muted-foreground hover:text-foreground",
              rowHover,
            )}
          >
            <PlusIcon aria-hidden className="size-4" />
            Create your first project
          </Link>
        ) : (
          groups.map((g) => (
            <div key={g.label ?? "all"}>
              {g.label ? (
                <h3 className="px-2.5 pt-2 pb-[3px] text-[0.6875rem] font-medium text-subtle-foreground">
                  {g.label}
                </h3>
              ) : null}
              <ul className="grid gap-px">
                {g.items.map((p) => (
                  <ProjectRow
                    key={p.id}
                    project={p}
                    open={p.id === openId}
                    starred={stars.includes(p.id)}
                    onStar={() => toggleStar(p.id)}
                    pathname={pathname}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
        {data.projects.length > 0 ? (
          <Link
            href={PROJECTS_HREF}
            onClick={closeOverlays}
            aria-current={allActive ? "page" : undefined}
            className={cn(
              "mt-1 flex h-8 items-center gap-2 rounded-lg pr-2.5 pl-[26px] text-[0.8125rem] font-medium text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground pointer-coarse:h-10",
              rowHover,
            )}
          >
            <span className="flex-1">
              {more > 0
                ? `${number.format(more)} more ${more === 1 ? "project" : "projects"}`
                : "All projects"}
            </span>
            <ArrowRightIcon aria-hidden className="size-[13px]" />
          </Link>
        ) : null}
      </nav>
    </>
  );
}

function Usage({ data }: { data: ShellData }) {
  const { closeOverlays } = useSidebar();
  const { used, limit } = data.responses;
  const level = meterLevel(used, limit);
  return (
    <div className="grid gap-[7px] px-2.5 pt-2.5 pb-3">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted-foreground">Responses</span>
        <span
          className={cn(
            "text-subtle-foreground tabular-nums",
            level === "over" && "font-medium text-destructive",
          )}
        >
          {number.format(used)} / {number.format(limit)}
          {data.workspace.plan === "pro" ? null : (
            <>
              {" · "}
              <UpgradeButton variant="link" onClick={closeOverlays} />
            </>
          )}
        </span>
      </div>
      <Progress
        value={Math.min(100, (used / Math.max(1, limit)) * 100)}
        aria-label="Responses this month"
        getAriaValueText={() =>
          `${number.format(used)} of ${number.format(limit)}${level === "over" ? ", limit reached" : ""}`
        }
        indicatorClassName={cn(
          "min-w-1.5 rounded-full",
          level === "ok" && "bg-success",
          level === "warn" && "bg-orange-600",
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
  const accountActive = isActive(ACCOUNT_HREF, pathname);
  return (
    <Sidebar>
      <SidebarHeader className="gap-0 p-3 pb-0">
        {/* Papertwig / workspace, then the button that hides the sidebar (owner: inside it). */}
        <div className="flex min-w-0 items-center gap-0.5">
          <Link
            href={PROJECTS_HREF}
            onClick={closeOverlays}
            aria-label="Papertwig, all projects"
            // A flex box, so the mark is centred, not set on a text line's baseline.
            className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", rowHover)}
          >
            <LogoMark size={24} />
          </Link>
          <span
            aria-hidden="true"
            className="flex h-8 items-center text-sm leading-none text-subtle-foreground"
          >
            /
          </span>
          <WorkspaceMenu data={data} />
          <SidebarTrigger
            data-sidebar-hide=""
            className="size-8 shrink-0 pointer-coarse:size-11"
            label={isMobile ? "Close menu" : "Hide sidebar"}
            // On desktop this button slides away with the sidebar: focus goes to the top
            // bar's "Show sidebar" instead of being lost.
            onClick={() => {
              if (!isMobile) requestAnimationFrame(() => focusFirst("[data-sidebar-show]"));
            }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            closeOverlays();
            openSearch();
          }}
          className="mt-2 flex h-9 items-center gap-2 rounded-[9px] bg-card px-2.5 text-[0.8125rem] text-muted-foreground shadow-xs ring-1 ring-border outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
        >
          <SearchIcon aria-hidden className="size-[15px]" />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded-[5px] bg-muted px-1.5 py-0.5 font-sans text-[0.6875rem] font-medium text-muted-foreground max-md:hidden">
            ⌘K
          </kbd>
        </button>
      </SidebarHeader>
      <SidebarContent className="gap-0 px-3">
        <Projects data={data} />
      </SidebarContent>
      <SidebarFooter className="gap-0 p-3 pt-0">
        <Usage data={data} />
        <div className="grid gap-px border-t border-border pt-1.5">
          <Link
            href={ACCOUNT_HREF}
            onClick={closeOverlays}
            data-testid="sidebar-account"
            title={
              data.user.name === data.user.email
                ? data.user.email
                : `${data.user.name} (${data.user.email})`
            }
            aria-current={accountActive ? "page" : undefined}
            className={cn(
              "flex h-9 min-w-0 items-center gap-2.5 rounded-lg px-2 text-[0.8125rem] font-medium text-foreground/80 aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:ring-1 aria-[current=page]:ring-border pointer-coarse:h-11",
              rowHover,
            )}
          >
            <UserAvatar src={data.user.avatar} size={22} className="size-[22px]" />
            <span className="min-w-0 truncate">
              <span className="sr-only">Account: </span>
              {data.user.name}
            </span>
          </Link>
          {/* A plain form post: /sign-out refuses posts from other sites. */}
          <form method="post" action="/sign-out">
            <button
              type="submit"
              className={cn(
                "flex h-9 w-full items-center gap-2.5 rounded-lg px-2 text-[0.8125rem] font-medium text-foreground/80 pointer-coarse:h-11",
                rowHover,
              )}
            >
              <span className="flex w-[22px] justify-center">
                <LogOutIcon aria-hidden className="size-[15px]" />
              </span>
              Log out
            </button>
          </form>
        </div>
        <PolicyLinks className="px-2 pt-2 text-[0.6875rem] text-subtle-foreground" />
      </SidebarFooter>
    </Sidebar>
  );
}

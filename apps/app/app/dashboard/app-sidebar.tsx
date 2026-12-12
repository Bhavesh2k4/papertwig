"use client";

import { Progress } from "@papertwig/ui/components/progress";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarTrigger,
  useSidebar,
} from "@papertwig/ui/components/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@papertwig/ui/components/tooltip";
import { LogoMark } from "@papertwig/ui/marks";
import { FolderIcon, LogOutIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { homeItem, isActive, type NavItem, projectsItem, settingsItem, toolItems } from "./nav";
import { ToolTile } from "./tool-tile";
import { UserAvatar } from "./user-avatar";

export type SidebarAccount = {
  name: string;
  email: string;
  avatar: string;
  workspaceName: string;
  planName: string;
  /** Inbox responses this calendar month against the plan's limit. */
  responses: { used: number; limit: number };
  /** Counts shown beside nav rows, by href. A row without one shows none. */
  counts: Record<string, number>;
};

const number = new Intl.NumberFormat("en-GB");

function NavLink({ item, icon, count }: { item: NavItem; icon: React.ReactNode; count?: number }) {
  const pathname = usePathname();
  const { closeOverlays } = useSidebar();
  const active = isActive(item.href, pathname);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={item.label}
        aria-current={active ? "page" : undefined}
        // Close the phone sheet or tablet overlay once a page is chosen.
        onClick={closeOverlays}
        render={<Link href={item.href} />}
      >
        {icon}
        <span className="min-w-0 truncate group-data-[collapsible=icon]:sr-only">{item.label}</span>
        {count === undefined ? null : (
          <span className="ml-auto text-xs font-normal text-subtle-foreground tabular-nums group-data-[collapsible=icon]:hidden">
            {number.format(count)}
          </span>
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ account }: { account: SidebarAccount }) {
  const { isMobile } = useSidebar();
  const { used, limit } = account.responses;
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 shrink-0 flex-row items-center gap-1 border-b border-border px-2.5 py-0 group-data-[collapsible=icon]:justify-center">
        <Link
          href={homeItem.href}
          aria-label="Papertwig home"
          className="inline-flex shrink-0 rounded-lg p-1.5 outline-hidden hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LogoMark size={28} />
        </Link>
        <div className="grid min-w-0 flex-1 px-1 leading-tight group-data-[collapsible=icon]:hidden">
          <span className="truncate text-sm font-semibold" data-testid="sidebar-workspace">
            {account.workspaceName}
          </span>
          <span className="text-xs text-subtle-foreground">{account.planName} plan</span>
        </div>
        {isMobile ? null : (
          <SidebarTrigger
            size="icon-sm"
            label="Collapse sidebar"
            className="group-data-[collapsible=icon]:hidden"
          />
        )}
      </SidebarHeader>
      <SidebarContent>
        {isMobile ? null : (
          <div className="hidden justify-center pt-2 group-data-[collapsible=icon]:flex">
            <SidebarTrigger size="icon-sm" label="Expand sidebar" />
          </div>
        )}
        <nav aria-label="Dashboard" className="pt-3">
          <SidebarGroup>
            <SidebarGroupLabel>Tools</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {toolItems.map((item) => (
                  <NavLink
                    key={item.href}
                    item={item}
                    icon={<ToolTile tool={item.tool} />}
                    count={account.counts[item.href]}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup className="pt-4">
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavLink
                  item={projectsItem}
                  icon={<FolderIcon aria-hidden />}
                  count={account.counts[projectsItem.href]}
                />
                <NavLink item={settingsItem} icon={<SettingsIcon aria-hidden />} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter className="gap-1 p-0 pb-3">
        <div className="border-t border-border px-5 pt-3.5 pb-2 group-data-[collapsible=icon]:hidden">
          <div className="flex justify-between gap-2 text-xs">
            <span className="font-semibold">Responses this month</span>
            <span className="text-subtle-foreground tabular-nums">
              {number.format(used)} / {number.format(limit)}
            </span>
          </div>
          <Progress
            value={Math.min(100, (used / limit) * 100)}
            aria-label="Responses this month"
            className="mt-2"
          />
        </div>
        <div
          data-testid="sidebar-account"
          className="mx-3 flex min-w-0 items-center gap-2.5 rounded-[10px] p-2 group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:px-0"
        >
          <UserAvatar src={account.avatar} size={28} className="size-7" />
          <div className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-[0.8125rem] font-semibold">{account.name}</span>
            {account.name === account.email ? null : (
              <span className="truncate text-xs text-subtle-foreground">{account.email}</span>
            )}
          </div>
          {/* A plain form post: /sign-out refuses posts from other sites. */}
          <form method="post" action="/sign-out" className="shrink-0">
            <Tooltip>
              <TooltipTrigger
                type="submit"
                aria-label="Sign out"
                className="inline-flex size-8 items-center justify-center rounded-lg text-subtle-foreground outline-hidden hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
              >
                <LogOutIcon aria-hidden className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Sign out</TooltipContent>
            </Tooltip>
          </form>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}

"use client";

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
  useSidebar,
} from "@papertwig/ui/components/sidebar";
import { BirdMark, birdOfTool, Logo, LogoMark } from "@papertwig/ui/marks";
import { FolderIcon, HouseIcon, LogOutIcon, SettingsIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { homeItem, isActive, type NavItem, projectsItem, settingsItem, toolItems } from "./nav";
import { UserAvatar } from "./user-avatar";

export type SidebarAccount = { name: string; workspaceName: string; avatar: string };

function NavLink({ item }: { item: NavItem }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const active = isActive(item.href, pathname);
  let icon = <SettingsIcon aria-hidden />;
  if (item.tool) icon = <BirdMark bird={birdOfTool[item.tool]} size={16} />;
  else if (item.href === homeItem.href) icon = <HouseIcon aria-hidden />;
  else if (item.href === projectsItem.href) icon = <FolderIcon aria-hidden />;

  return (
    <SidebarMenuItem data-tool={item.tool}>
      <SidebarMenuButton
        isActive={active}
        tooltip={item.label}
        aria-current={active ? "page" : undefined}
        // Close the mobile sheet once a page is chosen.
        onClick={() => setOpenMobile(false)}
        render={<Link href={item.href} />}
      >
        {icon}
        <span>{item.label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ account }: { account: SidebarAccount }) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-16 justify-center px-3 group-data-[collapsible=icon]:px-2">
        <Link
          href={homeItem.href}
          aria-label="Papertwig home"
          className="w-fit rounded-full outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <Logo size={26} className="group-data-[collapsible=icon]:hidden" />
          <LogoMark size={26} className="hidden group-data-[collapsible=icon]:inline-flex" />
        </Link>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Dashboard">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavLink item={homeItem} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Tools</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {toolItems.map((item) => (
                  <NavLink key={item.href} item={item} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavLink item={projectsItem} />
                <NavLink item={settingsItem} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <div
          data-testid="sidebar-account"
          className="flex min-w-0 items-center gap-2 px-2 py-1 group-data-[collapsible=icon]:px-0"
        >
          <UserAvatar src={account.avatar} size={32} className="size-8" />
          <div className="grid min-w-0 text-sm leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate font-semibold">{account.name}</span>
            <span
              className="truncate text-xs text-muted-foreground"
              data-testid="sidebar-workspace"
            >
              {account.workspaceName}
            </span>
          </div>
        </div>
        {/* A plain form post: /sign-out refuses posts from other sites. */}
        <form method="post" action="/sign-out">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton type="submit" tooltip="Sign out">
                <LogOutIcon aria-hidden />
                <span>Sign out</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </form>
      </SidebarFooter>
    </Sidebar>
  );
}

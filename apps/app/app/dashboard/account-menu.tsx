"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { useSidebar } from "@papertwig/ui/components/sidebar";
import { cn } from "@papertwig/ui/lib/utils";
import { LogOutIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useRef } from "react";
import { LEGAL_LINKS } from "../site-footer";
import type { ShellData } from "./app-sidebar";
import { ACCOUNT_HREF } from "./nav";
import { menuItem, rowHover } from "./sidebar-styles";
import { UserAvatar } from "./user-avatar";

// The person's name at the foot of the sidebar: Account, Log out and the policy pages.
export function AccountMenu({ user }: { user: ShellData["user"] }) {
  const { closeOverlays } = useSidebar();
  const signOut = useRef<HTMLFormElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-testid="sidebar-account"
          title={user.name === user.email ? user.email : `${user.name} (${user.email})`}
          className={cn(
            rowHover,
            "flex h-10 w-full items-center gap-2.5 px-2 text-sm font-medium data-popup-open:bg-foreground/10 pointer-coarse:h-11",
          )}
        >
          <UserAvatar src={user.avatar} size={24} className="size-6" />
          <span className="min-w-0 flex-1 truncate text-left">
            <span className="sr-only">Account: </span>
            {user.name}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" sideOffset={6} className="ink-panel w-60 p-1.5">
          <p className="truncate px-2.5 pt-1 pb-2 text-xs text-muted-foreground">{user.email}</p>
          <DropdownMenuItem
            className={menuItem}
            render={<Link href={ACCOUNT_HREF} onClick={closeOverlays} />}
          >
            <UserIcon aria-hidden />
            Account
          </DropdownMenuItem>
          <DropdownMenuItem className={menuItem} onClick={() => signOut.current?.requestSubmit()}>
            <LogOutIcon aria-hidden />
            Log out
          </DropdownMenuItem>
          <DropdownMenuSeparator className="my-1.5" />
          <div className="flex gap-1 px-1">
            {LEGAL_LINKS.slice(0, 3).map((policy) => (
              <DropdownMenuItem
                key={policy.href}
                className="h-7 cursor-pointer px-1.5 text-xs text-muted-foreground pointer-coarse:h-11"
                render={<Link href={policy.href} />}
              >
                {policy.label}
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* A plain form post: /sign-out refuses posts from other sites. Outside the menu, which
          is gone from the page by the time the form is sent. */}
      <form ref={signOut} method="post" action="/sign-out" hidden />
    </>
  );
}

"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { cn } from "@papertwig/ui/lib/utils";
import { ChevronLeftIcon, EllipsisIcon } from "lucide-react";
import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

// The full-screen builder's top bar (builder refresh): back to forms, the form's name, a
// Draft or Live badge, the tabs, and the page's own actions on the right. The builder's
// tabs switch in place (onTab) so unsaved edits stay; Responses is its own page. Laid out
// as in the owner's handoff: tabs centred from 1280px, at the right on tablets, and in a ⋯
// menu on phones.

export type Tab = "build" | "logic" | "settings" | "share" | "responses";
export type BuilderTab = Exclude<Tab, "responses">;
export const BUILDER_TABS: { tab: Tab; label: string }[] = [
  { tab: "build", label: "Build" },
  { tab: "logic", label: "Logic" },
  { tab: "settings", label: "Settings" },
  { tab: "share", label: "Share" },
  { tab: "responses", label: "Responses" },
];

export function tabHref(formId: string, tab: Tab): string {
  const base = `/dashboard/forms/${formId}`;
  return tab === "responses" ? `${base}/responses` : tab === "build" ? base : `${base}?tab=${tab}`;
}

export function FormBar({
  formId,
  name,
  live,
  current,
  onTab,
  children,
}: {
  formId: string;
  name: string;
  live: boolean;
  current: Tab;
  /** Set by the builder: its own tabs switch without leaving the page. */
  onTab?: (tab: BuilderTab) => void;
  /** Actions on the right: save status, Preview, Publish. */
  children?: ReactNode;
}) {
  const go = (tab: Tab) => (e: MouseEvent) => {
    if (!onTab || tab === "responses" || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onTab(tab);
  };
  return (
    <header className="relative z-30 flex h-14 items-center gap-2.5 border-b border-border bg-background pr-3 pl-2 max-md:h-[52px] max-md:gap-1">
      <Link
        href="/dashboard/forms"
        aria-label="Back to forms"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring max-md:size-10"
      >
        <ChevronLeftIcon aria-hidden className="size-[18px]" />
      </Link>
      <h1 className="truncate text-sm font-semibold max-md:text-[0.9375rem]">{name}</h1>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-[7px] py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">
        {live ? <span aria-hidden className="size-1.5 rounded-full bg-live" /> : null}
        {live ? "Live" : "Draft"}
      </span>
      <nav
        aria-label="Form"
        className="ml-auto flex gap-0.5 max-md:hidden xl:absolute xl:left-1/2 xl:ml-0 xl:-translate-x-1/2"
      >
        {BUILDER_TABS.map(({ tab, label }) => {
          const here = tab === current;
          return (
            <Link
              key={tab}
              href={tabHref(formId, tab)}
              aria-current={here ? "page" : undefined}
              onClick={go(tab)}
              className={cn(
                "inline-flex h-[34px] shrink-0 items-center rounded-lg px-3 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
                here && "bg-muted font-semibold text-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label="Logic, settings, share and responses"
              className="ml-auto size-10 md:hidden"
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {BUILDER_TABS.map(({ tab, label }) => (
            <DropdownMenuItem
              key={tab}
              render={<Link href={tabHref(formId, tab)} onClick={go(tab)} />}
              aria-current={tab === current ? "page" : undefined}
              className="min-h-11"
            >
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="flex shrink-0 items-center gap-2.5 md:ml-1.5 xl:ml-auto">{children}</div>
    </header>
  );
}

"use client";

import type { FormKind } from "@papertwig/core/form-templates";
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
import { FORM_STATES, type FormState } from "../../../status-dot";

// The full-screen builder's top bar (builder refresh): back to forms, the form's name, a
// Draft, Live or Closed badge, the tabs, and the page's own actions on the right. The builder's
// tabs switch in place (onTab) so unsaved edits stay; Waitlist (waitlist forms only, Phase
// 4 slice 6), Responses and Analytics (Phase 5 slice 7) are their own pages. Laid out as in the owner's handoff: tabs
// centred from 1280px, at the right from 1024px, and in a ⋯ menu on tablets and phones, where the
// actions take the room.

export type Tab = "build" | "logic" | "settings" | "share" | "waitlist" | "responses" | "analytics";
export type BuilderTab = Exclude<Tab, "waitlist" | "responses" | "analytics">;
const TABS: { tab: Tab; label: string }[] = [
  { tab: "build", label: "Build" },
  { tab: "logic", label: "Logic" },
  { tab: "settings", label: "Settings" },
  { tab: "share", label: "Share" },
  { tab: "waitlist", label: "Waitlist" },
  { tab: "responses", label: "Responses" },
  { tab: "analytics", label: "Analytics" },
];

/** The bar's tabs: Waitlist only on a form of kind `waitlist`. */
export function formTabs(kind: FormKind): { tab: Tab; label: string }[] {
  return kind === "waitlist" ? TABS : TABS.filter((t) => t.tab !== "waitlist");
}

const isPage = (tab: Tab) => tab === "waitlist" || tab === "responses" || tab === "analytics";

export function tabHref(formId: string, tab: Tab): string {
  const base = `/dashboard/forms/${formId}`;
  return isPage(tab) ? `${base}/${tab}` : tab === "build" ? base : `${base}?tab=${tab}`;
}

export function FormBar({
  formId,
  name,
  kind,
  state,
  current,
  onTab,
  children,
}: {
  formId: string;
  name: string;
  kind: FormKind;
  state: FormState;
  current: Tab;
  /** Set by the builder: its own tabs switch without leaving the page. */
  onTab?: (tab: BuilderTab) => void;
  /** Actions on the right: save status, Preview, Publish. */
  children?: ReactNode;
}) {
  const go = (tab: Tab) => (e: MouseEvent) => {
    if (!onTab || isPage(tab) || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    onTab(tab);
  };
  const tabs = formTabs(kind);
  return (
    <header className="relative z-30 flex h-14 items-center gap-2.5 border-b border-border bg-background pr-3 pl-2 max-md:h-[52px] max-md:gap-1">
      <a
        // Back to the forms of this form's project: the old address finds it. A plain link,
        // as that address is a route handler that redirects, not a page to fetch.
        href={`/dashboard/forms?form=${formId}`}
        aria-label="Back to forms"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring max-md:size-10"
      >
        <ChevronLeftIcon aria-hidden className="size-[18px]" />
      </a>
      <h1 className="truncate text-sm font-semibold max-md:text-[0.9375rem]">{name}</h1>
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-[7px] py-0.5 text-[0.6875rem] font-semibold text-muted-foreground">
        {state === "draft" ? null : (
          <span
            aria-hidden
            className={cn("size-1.5 rounded-full", state === "live" ? "bg-live" : "bg-destructive")}
          />
        )}
        {FORM_STATES[state]}
      </span>
      <nav
        aria-label="Form"
        className="ml-auto flex gap-0.5 max-lg:hidden xl:absolute xl:left-1/2 xl:ml-0 xl:-translate-x-1/2"
      >
        {tabs.map(({ tab, label }) => {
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
              aria-label={
                kind === "waitlist"
                  ? "Logic, settings, share, waitlist, responses and analytics"
                  : "Logic, settings, share, responses and analytics"
              }
              className="ml-auto size-10 lg:hidden"
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {tabs.map(({ tab, label }) => (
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
      <div className="flex shrink-0 items-center gap-2.5 lg:ml-1.5 xl:ml-auto">{children}</div>
    </header>
  );
}

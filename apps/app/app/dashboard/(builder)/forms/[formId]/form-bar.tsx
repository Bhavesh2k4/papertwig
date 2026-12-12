"use client";

import { Badge } from "@papertwig/ui/components/badge";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

// The full-screen builder's top bar (builder refresh): back to forms, the form's name, a
// Draft or Live badge, the tabs, and the page's own actions on the right. The builder's
// tabs switch in place (onTab) so unsaved edits stay; Responses is its own page.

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
  return (
    <header className="sticky top-0 z-30 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border bg-card px-3 py-2 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Link
          href="/dashboard/forms"
          aria-label="Back to forms"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:size-11"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
        </Link>
        <h1 className="truncate text-sm font-semibold">{name}</h1>
        <Badge variant={live ? "tool" : "secondary"} className="shrink-0">
          {live ? <span aria-hidden className="size-1.5 rounded-full bg-live" /> : null}
          {live ? "Live" : "Draft"}
        </Badge>
      </div>
      <nav
        aria-label="Form"
        className="col-span-2 row-start-2 -mx-1 flex gap-0.5 overflow-x-auto px-1 lg:col-span-1 lg:col-start-2 lg:row-start-1"
      >
        {BUILDER_TABS.map(({ tab, label }) => {
          const here = tab === current;
          return (
            <Link
              key={tab}
              href={tabHref(formId, tab)}
              aria-current={here ? "page" : undefined}
              onClick={(e) => {
                if (!onTab || tab === "responses" || e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                onTab(tab);
              }}
              className={cn(
                "shrink-0 rounded-md px-3 py-1.5 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring",
                here && "bg-muted font-semibold text-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="flex items-center justify-end gap-2">{children}</div>
    </header>
  );
}

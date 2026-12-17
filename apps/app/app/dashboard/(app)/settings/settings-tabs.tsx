"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/dashboard/settings", label: "General", owner: false },
  { href: "/dashboard/settings/people", label: "People", owner: false },
  { href: "/dashboard/settings/plan", label: "Plan and usage", owner: true },
  { href: "/dashboard/settings/webhooks", label: "Webhooks", owner: true },
];

// Settings' sections as underlined tabs. Each is its own page, so they are links, and the
// open one is marked aria-current.
export function SettingsTabs({ owner }: { owner: boolean }) {
  const path = usePathname().replace(/\/+$/, "");
  return (
    <nav aria-label="Settings sections" className="min-w-0 overflow-x-auto">
      <ul className="flex gap-6 border-b border-border">
        {TABS.filter((tab) => owner || !tab.owner).map((tab) => {
          const on = path === tab.href;
          return (
            <li key={tab.href} className="shrink-0">
              <Link
                href={tab.href}
                aria-current={on ? "page" : undefined}
                className={`relative inline-flex h-11 items-center rounded-sm text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${
                  on
                    ? "text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

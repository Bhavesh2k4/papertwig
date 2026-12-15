"use client";

import { Dialog, DialogContent, DialogTitle } from "@papertwig/ui/components/dialog";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon, FileTextIcon, SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useMemo, useState } from "react";
import { ACCOUNT_HREF, PROJECTS_HREF, projectHref, SETTINGS_HREF } from "./nav";
import { ProjectTile } from "./project-tile";

// ⌘K (Ctrl+K elsewhere) or the sidebar's Search: jump to a project, a form or a page.
// Everything it searches is already in the dashboard layout, so it filters in the browser.
// Built on the Dialog we have; a combobox over a short list needs no library (REUSE.md).

export type SearchItems = {
  projects: { id: string; name: string; slug: string }[];
  forms: { id: string; name: string; projectName: string }[];
  /** Project ids opened most recently first: what shows before anything is typed. */
  recent: string[];
};

type Result = {
  key: string;
  kind: "project" | "form" | "page";
  label: string;
  note: string;
  href: string;
  tileId?: string;
};

const PAGES: Result[] = [
  { key: "p:all", kind: "page", label: "All projects", note: "Page", href: PROJECTS_HREF },
  {
    key: "p:new",
    kind: "page",
    label: "New project",
    note: "Page",
    href: `${PROJECTS_HREF}?new=1`,
  },
  {
    key: "p:settings",
    kind: "page",
    label: "Workspace settings",
    note: "Page",
    href: SETTINGS_HREF,
  },
  {
    key: "p:plan",
    kind: "page",
    label: "Plan and usage",
    note: "Page",
    href: `${SETTINGS_HREF}/plan`,
  },
  {
    key: "p:hooks",
    kind: "page",
    label: "Webhooks",
    note: "Page",
    href: `${SETTINGS_HREF}/webhooks`,
  },
  { key: "p:account", kind: "page", label: "Account settings", note: "Page", href: ACCOUNT_HREF },
];
const SHOWN = 8;

const SearchContext = createContext<{ open: () => void }>({ open: () => {} });

export function useSearch() {
  return useContext(SearchContext);
}

function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[3px] bg-highlight/70 text-inherit">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}

function Palette({ items, onClose }: { items: SearchItems; onClose: () => void }) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const q = query.trim().toLowerCase();

  const all = useMemo<Result[]>(
    () => [
      ...items.projects.map((p) => ({
        key: `j:${p.id}`,
        kind: "project" as const,
        label: p.name,
        note: "Project",
        href: projectHref(p.slug),
        tileId: p.id,
      })),
      ...items.forms.map((f) => ({
        key: `f:${f.id}`,
        kind: "form" as const,
        label: f.name,
        note: `Form · ${f.projectName}`,
        href: `/dashboard/forms/${f.id}`,
      })),
      ...PAGES,
    ],
    [items],
  );

  const hits = useMemo(() => {
    if (q) return all.filter((r) => r.label.toLowerCase().includes(q));
    const byId = new Map(all.filter((r) => r.kind === "project").map((r) => [r.tileId, r]));
    const recent = items.recent.flatMap((id) => byId.get(id) ?? []);
    const rest = all.filter((r) => r.kind === "project" && !recent.includes(r));
    return [...recent, ...rest].slice(0, 5).concat(PAGES.slice(0, 3));
  }, [all, q, items.recent]);
  const shown = hits.slice(0, SHOWN);
  const index = Math.min(active, Math.max(0, shown.length - 1));

  const go = (r: Result | undefined) => {
    if (!r) return;
    onClose();
    router.push(r.href);
  };

  const heading = q
    ? `${hits.length} ${hits.length === 1 ? "result" : "results"}${hits.length > SHOWN ? `, showing ${SHOWN}` : ""}`
    : "Jump to";

  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-5">
        <SearchIcon aria-hidden className="size-[18px] shrink-0 text-subtle-foreground" />
        <input
          // biome-ignore lint/a11y/noAutofocus: the dialog opens to type into
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={shown[index] ? `${listId}-${index}` : undefined}
          aria-autocomplete="list"
          aria-label="Search projects, forms and pages"
          placeholder="Search projects, forms and pages"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(shown.length - 1, i + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(shown[index]);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-subtle-foreground"
        />
        <kbd className="rounded-[5px] bg-muted px-1.5 py-0.5 font-sans text-[0.6875rem] font-medium text-muted-foreground max-sm:hidden">
          Esc
        </kbd>
      </div>
      <div className="max-h-[min(60dvh,420px)] overflow-y-auto p-2">
        <p
          aria-live="polite"
          className="px-2.5 pt-1.5 pb-2 text-xs font-medium text-subtle-foreground"
        >
          {shown.length === 0 ? `Nothing matches “${query.trim()}”` : heading}
        </p>
        <div id={listId} role="listbox" aria-label="Results" className="grid gap-px">
          {shown.map((r, i) => (
            // Keyboard use goes through the input (aria-activedescendant); a click opens it.
            // biome-ignore lint/a11y/useKeyWithClickEvents: the combobox input handles keys
            <div
              key={r.key}
              id={`${listId}-${i}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === index}
              onMouseMove={() => setActive(i)}
              onClick={() => go(r)}
              className={cn(
                "flex h-11 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-sm",
                i === index && "bg-muted",
              )}
            >
              {r.tileId ? (
                <ProjectTile id={r.tileId} name={r.label} className="size-6 text-[0.6875rem]" />
              ) : (
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
                >
                  {r.kind === "form" ? (
                    <FileTextIcon className="size-3.5" />
                  ) : (
                    <ArrowRightIcon className="size-3.5" />
                  )}
                </span>
              )}
              <span className="min-w-0 flex-1 truncate font-medium">
                <Highlight text={r.label} query={q} />
              </span>
              <span className="max-w-[45%] shrink-0 truncate text-xs text-subtle-foreground">
                {r.note}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div
        aria-hidden="true"
        className="flex items-center gap-4 border-t border-border bg-background px-5 py-2.5 text-xs text-muted-foreground max-sm:hidden"
      >
        <span>↑↓ Move</span>
        <span>↵ Open</span>
        <span>Esc Close</span>
      </div>
    </>
  );
}

export function SearchProvider({
  items,
  children,
}: {
  items: SearchItems;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);
  return (
    <SearchContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-[12dvh] translate-y-0 gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[588px]"
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          {open ? <Palette items={items} onClose={() => setOpen(false)} /> : null}
        </DialogContent>
      </Dialog>
    </SearchContext.Provider>
  );
}

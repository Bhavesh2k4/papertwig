"use client";

import type { FormDefinition, Layout } from "@papertwig/core";
import { themeStyle } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";
import { Logo } from "@papertwig/ui/marks";
import { ChevronDownIcon, ChevronUpIcon, EyeOffIcon } from "lucide-react";
import type { ReactNode } from "react";
import { pictureUrl, useBuilderFiles } from "./files";
import type { Items, Part } from "./settings-items";

/** One part of the sketch: faint while its setting is off, outlined while pointed at. */
function Bit({
  part,
  on,
  lit,
  className,
  children,
}: {
  part: Part;
  on: boolean;
  lit: Part | null;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      // The form around it wears the customer's look; the outline is ours.
      data-tool="forms"
      className={cn(
        "rounded-[3px] outline-2 outline-offset-4 outline-transparent transition-[outline-color,opacity] duration-150",
        lit === part && "outline-tool",
        !on && (lit === part ? "opacity-60" : "opacity-25"),
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * The form's first question in its own theme, with what Settings › General changes. A
 * drawing, not the form: every part shows, so a line can point at it (Preview is the form).
 */
export function FormSketch({
  draft,
  items,
  lit,
}: {
  draft: FormDefinition;
  items: Items;
  /** The setting pointed at. */
  lit: Part | null;
}) {
  const files = useBuilderFiles();
  const badge = items.badge.on;
  const loadingImageId = draft.settings?.loadingImageId;
  const paged = draft.layout !== "single";
  const shown = draft.questions.slice(0, draft.layout === "steps" ? 1 : 2);
  const questions = shown.length > 0 ? shown : [{ id: "none", label: "Your first question" }];
  const privacy = (draft.settings?.privacyUrl ?? "") !== "";
  return (
    <div
      aria-hidden
      style={themeStyle(draft)}
      className="customer-look relative flex h-[420px] select-none flex-col overflow-hidden rounded-sm border border-border bg-card text-foreground"
    >
      {lit === "loading" || lit === "anonymous" ? (
        <div className="absolute inset-0 z-10 grid content-center justify-items-center gap-4 bg-card px-10 text-center">
          {lit === "loading" ? (
            <>
              {loadingImageId ? (
                <img
                  crossOrigin="anonymous"
                  src={pictureUrl(files, loadingImageId)}
                  alt=""
                  className="max-h-16 max-w-40 object-contain"
                />
              ) : badge ? (
                <span className="grid justify-items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Logo size={26} />
                  pitcher forms
                </span>
              ) : null}
              {/* The tear, as far as the form has loaded. */}
              <svg
                aria-hidden
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="absolute inset-x-0 top-[62%] h-3 w-full fill-none stroke-primary"
              >
                <path
                  d="M0 1L5 3L11 1.5L17 3.5L22 .5L29 2.5L35 1L41 3L48 1.5L54 3.5L60 1L66 2"
                  strokeWidth="1.6"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </>
          ) : (
            <>
              <EyeOffIcon className="size-7 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Nobody is asked for a name, email, phone, address or signature.
              </p>
            </>
          )}
        </div>
      ) : null}
      <div className="h-1 shrink-0">
        <Bit part="bar" on={items.bar.on} lit={lit} className="rounded-none outline-offset-0">
          <div className="h-1 bg-foreground/10">
            <div className="h-full w-2/5 bg-foreground" />
          </div>
        </Bit>
      </div>
      <div className="flex flex-1 flex-col px-8 pt-14">
        <Bit part="layout" on lit={lit} className="grid gap-2.5">
          {/* Fixed heights, so the first answer sits at the same place in every layout. */}
          <p className="h-7 truncate text-lg font-semibold">
            {draft.layout === "sections" ? (draft.sections?.[0]?.title ?? "Page 1") : null}
          </p>
          {questions.map((q, k) => (
            <div key={q.id} className={cn("grid gap-2.5", k > 0 && "mt-2.5")}>
              <p
                className={cn(
                  "font-semibold",
                  k === 0 && "flex h-14 items-end",
                  draft.layout === "steps" ? "text-xl leading-7" : "text-sm",
                )}
              >
                <span className="line-clamp-2">{q.label || "Untitled question"}</span>
              </p>
              <Bit part={k === 0 ? "advance" : "layout"} on lit={lit}>
                <div className="h-9 rounded-lg border border-input/60" />
              </Bit>
            </div>
          ))}
        </Bit>
        <div className="mt-5 flex gap-2">
          {paged && !items.arrows.on ? (
            <Bit part="arrows" on lit={lit}>
              <span className="flex h-8 items-center rounded-lg border border-border px-3 text-xs">
                Back
              </span>
            </Bit>
          ) : null}
          {items.advance.on ? (
            <span className="flex h-8 items-center text-xs text-muted-foreground">
              Moves on by itself
            </span>
          ) : (
            <span className="flex h-8 items-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground">
              {paged ? "OK" : "Submit"}
            </span>
          )}
        </div>
      </div>
      <div className="flex h-12 shrink-0 items-center justify-between px-4">
        <div className="flex items-center gap-4 text-[0.6875rem] text-muted-foreground">
          <Bit part="badge" on={items.badge.on} lit={lit}>
            Made with <b>papertwig</b>
          </Bit>
          <Bit part="privacy" on={privacy} lit={lit}>
            <span className="underline underline-offset-2">Privacy notice</span>
          </Bit>
        </div>
        <Bit part="arrows" on={items.arrows.on} lit={lit}>
          <span className="flex overflow-hidden rounded-md bg-primary text-primary-foreground">
            <ChevronUpIcon className="m-1 size-4" />
            <ChevronDownIcon className="m-1 size-4" />
          </span>
        </Bit>
      </div>
    </div>
  );
}

/** A layout in a few lines: blue for the one picked. */
export function LayoutPicture({ layout, picked }: { layout: Layout; picked: boolean }) {
  const strong = picked ? "fill-tool" : "fill-foreground/45";
  const pale = picked ? "fill-tool-tint" : "fill-foreground/12";
  return (
    <svg viewBox="0 0 48 28" aria-hidden="true" className="w-12 shrink-0">
      <rect x="0.5" y="0.5" width="47" height="27" rx="2" className="fill-card stroke-border" />
      {layout === "steps" ? (
        <>
          <rect x="10" y="8" width="18" height="2.5" className={strong} />
          <rect x="10" y="14" width="28" height="5" rx="1" className={pale} />
        </>
      ) : layout === "single" ? (
        [4, 11.5, 19].map((y) => (
          <g key={y}>
            <rect x="10" y={y} width="14" height="1.5" className={strong} />
            <rect x="10" y={y + 2.5} width="28" height="3" rx="0.5" className={pale} />
          </g>
        ))
      ) : (
        [6, 26].map((x) => (
          <g key={x}>
            <rect x={x} y="5" width="16" height="18" rx="1" className={pale} />
            <rect x={x + 2.5} y="8" width="7" height="1.5" className={strong} />
            <rect x={x + 2.5} y="12" width="11" height="2.5" className={strong} />
            <rect x={x + 2.5} y="17" width="11" height="2.5" className={strong} />
          </g>
        ))
      )}
    </svg>
  );
}

"use client";

import { wallPath, wallSnippet } from "@papertwig/core/testimonial-wall";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { Textarea } from "@papertwig/ui/components/textarea";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon, CodeIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { SaveIndicator } from "../../../../../(builder)/forms/[formId]/builder/save-indicator";
import type { SaveStatus } from "../../../../../(builder)/forms/[formId]/builder/use-autosave";
import { CopyButton } from "../../../../../copy-button";
import { CELL } from "./wall-looks";

type Embed = {
  origin: string;
  slug: string;
  /** The sites that may embed it, one a line, as typed. */
  sites: string;
  sitesProblem: string | undefined;
  onSites: (sites: string) => void;
};

/**
 * Back to the walls, the wall's link, whether changes are saved, its code, and the wall itself.
 * Open goes through the signed route, so the owner's own visit is not counted.
 */
export function WallStrip({
  wallsHref,
  openHref,
  status,
  ...embed
}: Embed & { wallsHref: string; openHref: string; status: SaveStatus }) {
  const url = `${embed.origin}${wallPath(embed.slug)}`;
  return (
    <div className="flex min-h-12 flex-wrap items-stretch border-b border-border bg-background">
      <Link href={wallsHref} className={cn(CELL, "border-r border-border")}>
        <ArrowLeftIcon aria-hidden className="size-3.5" /> Walls
      </Link>
      <span className="flex min-w-0 flex-1 items-center gap-1 px-[18px] max-md:order-last max-md:min-h-11 max-md:basis-full max-md:border-t max-md:border-border">
        <span className="min-w-0 truncate font-mono text-[0.8125rem]">
          {url.replace(/^https?:\/\//, "")}
        </span>
        <CopyButton value={url} label="Copy link" />
      </span>
      <span className="flex items-center px-[18px] max-md:ml-auto max-md:px-2">
        <SaveIndicator status={status} compact />
      </span>
      <EmbedCode {...embed} />
      <a
        href={openHref}
        target="_blank"
        rel="noopener"
        className={cn(CELL, "border-l border-border")}
      >
        <ExternalLinkIcon aria-hidden className="size-3.5" /> Open
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    </div>
  );
}

/** The code for the owner's site, and which sites may use it. */
function EmbedCode({ origin, slug, sites, sitesProblem, onSites }: Embed) {
  const id = useId();
  const code = wallSnippet(origin, slug);
  return (
    <Popover>
      <PopoverTrigger className={cn(CELL, "border-l border-border")}>
        <CodeIcon aria-hidden className="size-3.5" /> Embed
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Embed"
        className="w-90 max-w-[calc(100vw-2rem)] gap-4 rounded-sm p-4"
      >
        <div className="grid gap-2">
          <p className="text-[0.8125rem] font-medium">Paste this where the wall should show</p>
          <div className="flex min-w-0 items-start gap-1 rounded-sm border border-border bg-background p-2.5">
            <pre className="m-0 min-w-0 flex-1 font-mono text-xs leading-relaxed break-all whitespace-pre-wrap">
              {code}
            </pre>
            <CopyButton value={code} label="Copy the code" />
          </div>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={id} className="text-[0.8125rem] font-medium">
            Only on these sites
          </label>
          <Textarea
            id={id}
            rows={2}
            maxLength={5000}
            value={sites}
            onChange={(e) => onSites(e.currentTarget.value)}
            placeholder="Any site. Or one a line: example.com"
            spellCheck={false}
            className="min-h-16 font-mono text-[0.8125rem]"
            aria-invalid={sitesProblem ? true : undefined}
            aria-describedby={sitesProblem ? `${id}-error` : undefined}
          />
          {sitesProblem ? (
            <p id={`${id}-error`} className="text-[0.8125rem] text-destructive">
              {sitesProblem}
            </p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

"use client";

import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { cn } from "@papertwig/ui/lib/utils";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { useState } from "react";
import { Buyer, Gone, Source, VideoSource } from "./post-source";
import { Decide, type Doing, Face, More, Stars, Tags, Tick } from "./testimonial-parts";

// The two looks of the Testimonials tab (owner's picks, 2026-12-26): cards, as visitors see
// them on a wall, or a list with the words in front and the buttons beside them.

type Props = { rows: readonly OwnerTestimonial[]; doing: Doing };

export function CardsLook({ rows, doing }: Props) {
  return (
    <ul
      data-testid="owner-testimonials"
      className="m-0 list-none columns-1 gap-4 p-0 sm:columns-2 min-[68.75rem]:columns-3"
    >
      {rows.map((t) => (
        <li
          key={t.id}
          className={cn(
            "mb-4 break-inside-avoid rounded-sm border border-border bg-card",
            doing.ticked.has(t.id) && "border-foreground",
          )}
        >
          <div className="grid gap-3.5 p-[18px]">
            <div className="flex min-h-4 items-center gap-3">
              {t.post ? <PlatformMark platform={t.post.platform} /> : null}
              <Stars rating={t.rating} />
              <Tick t={t} doing={doing} className="ml-auto" />
            </div>
            <p className="text-[0.9375rem] leading-relaxed text-pretty break-words whitespace-pre-line">
              {t.text}
            </p>
            <Gone t={t} />
            {t.video ? <VideoSource video={t.video} /> : null}
            <div className="flex items-center gap-3">
              <Face t={t} />
              <div className="min-w-0">
                <p className="text-sm font-semibold break-words">{t.authorName}</p>
                <Role t={t} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.8125rem] text-muted-foreground">
              <Source t={t} />
              <Buyer t={t} />
              <Tags t={t} doing={doing} />
            </div>
          </div>
          <div className="flex items-center gap-2 border-t border-divider px-[18px] py-2.5">
            <Decide t={t} doing={doing} />
            <span className="ml-auto">
              <More t={t} doing={doing} />
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Role({ t }: { t: OwnerTestimonial }) {
  const line = t.authorRole ?? t.post?.handle;
  return line ? <p className="text-[0.8125rem] break-words text-muted-foreground">{line}</p> : null;
}

export function ListLook({ rows, doing }: Props) {
  // The one shown in full; the others are cut to two lines.
  const [full, setFull] = useState<string | null>(null);
  return (
    <ul
      data-testid="owner-testimonials"
      className="m-0 list-none divide-y divide-divider rounded-sm border border-border bg-card p-0"
    >
      {rows.map((t) => (
        <li
          key={t.id}
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 px-[18px] py-4 hover:bg-background md:grid-cols-[auto_minmax(0,1fr)_auto]"
        >
          <Tick t={t} doing={doing} className="mt-1" />
          <div className="grid min-w-0 content-start gap-2.5">
            <button
              type="button"
              aria-expanded={full === t.id}
              onClick={() => setFull(full === t.id ? null : t.id)}
              className="w-full rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className={cn(
                  "max-w-[72ch] text-[0.9375rem] leading-relaxed break-words",
                  full === t.id ? "block whitespace-pre-line" : "line-clamp-2",
                )}
              >
                {t.text}
              </span>
            </button>
            <Gone t={t} />
            {t.video ? <VideoSource video={t.video} /> : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.8125rem] text-muted-foreground">
              <span className="flex min-w-0 items-center gap-2">
                <Face t={t} small />
                <span className="font-medium break-words text-foreground">{t.authorName}</span>
              </span>
              <Role t={t} />
              <Stars rating={t.rating} />
              <Buyer t={t} />
              <Tags t={t} doing={doing} />
            </div>
          </div>
          <div className="flex flex-col gap-2.5 max-md:col-start-2 md:items-end">
            <div className="flex items-center gap-2 md:-mr-2">
              <Decide t={t} doing={doing} />
              <More t={t} doing={doing} />
            </div>
            <p className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-muted-foreground">
              {t.post ? <PlatformMark platform={t.post.platform} className="size-3.5" /> : null}
              <Source t={t} />
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

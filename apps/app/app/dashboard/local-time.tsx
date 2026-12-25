"use client";

import { cn } from "@papertwig/ui/lib/utils";
import { useSyncExternalStore } from "react";

const MINUTE = { hour: "2-digit", minute: "2-digit" } as const;
const DAY = { day: "numeric", month: "short" } as const;

const FORMATS = {
  /** "14 Dec", with the year when it is not this one. */
  day: DAY,
  /** "14 Dec 2026" */
  date: { dateStyle: "medium" },
  /** "14 Dec 2026, 13:51" */
  dateTime: { dateStyle: "medium", timeStyle: "short" },
  /** "Monday 14 December 2026 at 13:51" */
  full: { dateStyle: "full", timeStyle: "short" },
  /** "Monday 14 Dec, 13:51" */
  weekday: { weekday: "long", ...DAY, ...MINUTE },
  /** "14 Dec, 13:51" */
  until: { ...DAY, ...MINUTE },
  /** "13:51" */
  time: MINUTE,
} satisfies Record<string, Intl.DateTimeFormatOptions>;

function text(at: Date, show: keyof typeof FORMATS, timeZone?: string): string {
  const year = show === "day" && at.getFullYear() !== new Date().getFullYear();
  const options: Intl.DateTimeFormatOptions = year ? { ...DAY, year: "numeric" } : FORMATS[show];
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).format(at);
}

const never = () => () => {};

// A moment in the reader's own time zone (owner, 2026-12-25: never UTC on screen). Only the
// browser knows the zone, so the server's text (UTC) holds the space, unseen, until the page is live.
export function LocalTime({ at, show }: { at: Date; show: keyof typeof FORMATS }) {
  const live = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return (
    <time dateTime={at.toISOString()} className={cn(!live && "invisible")}>
      {text(at, show, live ? undefined : "UTC")}
    </time>
  );
}

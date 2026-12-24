import type { Figure } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { FigureChange } from "../../figure-change";
import { projectHref } from "../../nav";
import { SparkLine } from "../../spark-line";
import { swatch } from "../../swatch";
import { ProjectActions } from "./project-actions";

const number = new Intl.NumberFormat("en-GB");

/** The period every card counts. */
export const CARD_DAYS = 30;

// One project on All projects (Phase 10; owner's pick, 2026-12-24): its responses over the
// last 30 days with their line, and what waits for the owner. The name's link covers the
// card, so all of it opens the project; the ⋯ menu lies above it.
export function ProjectCard({
  id,
  name,
  slug,
  host,
  address,
  responses,
  waiting,
  empty,
  locked,
  canDelete,
  faded,
}: {
  id: string;
  name: string;
  slug: string;
  host: string;
  /** Where visitors find it: its own domain when one is active, else `host`. */
  address: { label: string; url: string };
  responses: Figure;
  /** Ideas and testimonials to approve, and drafts to publish, as on the Overview. */
  waiting: number;
  /** It has no form yet. */
  empty: boolean;
  locked: boolean;
  canDelete: boolean;
  /** Out of the way while a new project is named, and back when pointed at. */
  faded: boolean;
}) {
  const n = responses.now ?? 0;
  return (
    <li
      className={cn(
        "relative flex flex-col overflow-hidden rounded-sm border border-border bg-card transition-[border-color,opacity] hover:border-input",
        faded && "opacity-45 focus-within:opacity-100 hover:opacity-100",
      )}
    >
      <div className="flex items-start gap-3 pt-4 pr-2.5 pl-[18px]">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden className={cn("size-3 shrink-0 rounded-[3px]", swatch(id))} />
            <h2
              title={name}
              className="min-w-0 truncate text-base font-semibold tracking-[-0.01em]"
            >
              <Link
                href={projectHref(slug)}
                className="outline-none after:absolute after:inset-0 after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {name}
              </Link>
            </h2>
          </div>
          <p className="mt-0.5 truncate text-[0.8125rem] text-muted-foreground">{address.label}</p>
        </div>
        <div className="relative z-10 -mt-1.5">
          <ProjectActions id={id} name={name} host={host} url={address.url} canDelete={canDelete} />
        </div>
      </div>
      <p className="mt-5 flex items-baseline gap-2 px-[18px]">
        <span className="text-2xl leading-none font-semibold tracking-[-0.02em] tabular-nums">
          {number.format(n)}
        </span>{" "}
        <span className="text-[0.8125rem] text-muted-foreground">
          {n === 1 ? "response" : "responses"} in {CARD_DAYS} days
        </span>
        <span className="ml-auto tabular-nums">
          <FigureChange figure={responses} />
        </span>
      </p>
      {/* Without a line, only cards beside others keep its height. */}
      <div className={cn("mt-3 h-[88px]", n === 0 && "@max-xl:h-3")}>
        {n > 0 ? <SparkLine days={responses.days} /> : null}
      </div>
      <p className="flex h-11 items-center justify-between gap-3 border-t border-border bg-background px-[18px] text-[0.8125rem]">
        <span
          className={cn(
            "truncate",
            waiting > 0 || locked ? "font-medium" : "text-muted-foreground",
          )}
        >
          {locked
            ? "Locked: takes no responses"
            : waiting > 0
              ? `${number.format(waiting)} waiting for you`
              : empty
                ? "Make its first form"
                : "All caught up"}
        </span>
        <ArrowRightIcon aria-hidden className="size-4 shrink-0 text-subtle-foreground" />
      </p>
    </li>
  );
}

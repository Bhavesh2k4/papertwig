import {
  type BoardSnapshot,
  ROADMAP_COLUMNS,
  type RoadmapColumn,
  roadmap,
} from "@papertwig/core/feedback";
import { boardDate } from "../feedback/board-data";
import { BOARD_LINK } from "../feedback/board-frame";

// The roadmap's three columns, on its own page and in a site's (`/embed/roadmap`).

/** Shipped ideas shown before "Show all", newest shipped first. */
const SHIPPED_SHOWN = 50;

const HEADINGS: Record<RoadmapColumn, { title: string; empty: string }> = {
  planned: { title: "Planned", empty: "Nothing planned yet." },
  in_progress: { title: "In progress", empty: "Nothing in progress right now." },
  shipped: { title: "Shipped", empty: "Nothing shipped yet." },
};

export function RoadmapColumns({
  snapshot,
  allShipped = false,
}: {
  snapshot: BoardSnapshot;
  allShipped?: boolean;
}) {
  const columns = roadmap(snapshot.ideas);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  return (
    <div className="grid gap-x-5 gap-y-8 sm:grid-cols-3 sm:items-start">
      {ROADMAP_COLUMNS.map((column) => {
        const ideas = columns[column];
        const shown = column === "shipped" && !allShipped ? ideas.slice(0, SHIPPED_SHOWN) : ideas;
        return (
          <section
            key={column}
            aria-labelledby={`${column}-heading`}
            className="grid min-w-0 gap-3"
            data-testid={`roadmap-${column}`}
          >
            <h2
              id={`${column}-heading`}
              className="border-b border-border pb-2.5 text-[0.9375rem] font-semibold"
            >
              {HEADINGS[column].title}{" "}
              <span className="font-normal text-subtle-foreground tabular-nums">
                {ideas.length}
              </span>
            </h2>
            {shown.length === 0 ? (
              <p className="text-sm text-muted-foreground">{HEADINGS[column].empty}</p>
            ) : (
              <ul className="grid gap-3">
                {shown.map((i) => (
                  <RoadmapCard
                    key={i.id}
                    idea={i}
                    tag={i.categoryId ? names.get(i.categoryId) : undefined}
                  />
                ))}
              </ul>
            )}
            {shown.length < ideas.length ? (
              <a
                href="/roadmap?shipped=all"
                className={`${BOARD_LINK} justify-self-start text-sm font-medium underline underline-offset-4`}
              >
                Show all {ideas.length} shipped
              </a>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function RoadmapCard({
  idea: i,
  tag,
}: {
  idea: BoardSnapshot["ideas"][number];
  tag: string | undefined;
}) {
  return (
    <li className="grid gap-1 rounded-sm border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-pretty break-words">
        <a href={`/feedback/${i.id}`} className={BOARD_LINK}>
          {i.title}
        </a>
      </h3>
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <span className="tabular-nums">
          {i.votes} {i.votes === 1 ? "vote" : "votes"}
        </span>
        {tag ? <span>{tag}</span> : null}
        {i.shippedAt ? (
          <time dateTime={i.shippedAt}>{boardDate.format(new Date(i.shippedAt))}</time>
        ) : null}
      </p>
    </li>
  );
}

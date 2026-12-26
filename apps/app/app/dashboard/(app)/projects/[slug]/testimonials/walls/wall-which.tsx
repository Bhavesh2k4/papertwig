"use client";

import { TAGS_MAX } from "@papertwig/core/testimonial-organise";
import { PLATFORM_NAMES } from "@papertwig/core/testimonial-post";
import {
  WALL_PICKED_MAX,
  type WallChoice,
  type WallDraft,
  type WallPick,
} from "@papertwig/core/testimonial-wall";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { cn } from "@papertwig/ui/lib/utils";
import { FOCUS } from "./wall-looks";
import { Segments } from "./wall-segments";

const PICKS: { value: WallPick; name: string }[] = [
  { value: "all", name: "All" },
  { value: "filter", name: "By tag" },
  { value: "hand", name: "By hand" },
];
const STARS = [
  { value: 0, name: "Any", title: "Any number of stars" },
  { value: 2, name: "2", title: "2 stars" },
  { value: 3, name: "3", title: "3 stars" },
  { value: 4, name: "4", title: "4 stars" },
  { value: 5, name: "5", title: "5 stars" },
];

type Props = {
  draft: WallDraft;
  change: (part: Partial<WallDraft>) => void;
  choices: WallChoice[];
  tags: string[];
};

/** Which approved testimonials the wall shows: all, by tag and stars, or those ticked. */
export function WhichTestimonials({ problem, ...props }: Props & { problem: string | undefined }) {
  const { draft, change } = props;
  return (
    <div className="grid gap-3.5">
      <Segments
        label="Which testimonials"
        options={PICKS}
        value={draft.pick}
        onChange={(pick) => change({ pick })}
      />
      {draft.pick === "filter" ? <ByTag {...props} /> : null}
      {draft.pick === "hand" ? <ByHand {...props} /> : null}
      <p role="status" className="text-[0.8125rem] text-muted-foreground empty:hidden">
        {problem}
      </p>
    </div>
  );
}

function ByTag({ draft, change, tags }: Props) {
  // A tag no longer on any testimonial can still be taken off.
  const all = [...tags, ...draft.tags.filter((t) => !tags.includes(t))];
  return (
    <div className="grid gap-3">
      {all.length > 0 ? (
        <fieldset className="m-0 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto border-0 p-0">
          <legend className="sr-only">Tags</legend>
          {all.map((t) => {
            const on = draft.tags.includes(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                disabled={!on && draft.tags.length >= TAGS_MAX}
                onClick={() =>
                  change({ tags: on ? draft.tags.filter((x) => x !== t) : [...draft.tags, t] })
                }
                className={cn(
                  "h-8 max-w-full truncate rounded-sm border px-2.5 text-[0.8125rem] disabled:opacity-50 pointer-coarse:h-11",
                  FOCUS,
                  on ? "border-foreground bg-muted font-medium" : "border-border bg-card",
                )}
              >
                {t}
              </button>
            );
          })}
        </fieldset>
      ) : (
        <p className="text-[0.8125rem] text-muted-foreground">
          No tags yet. Add them on the Testimonials tab.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
        <span className="text-muted-foreground">Stars, at least</span>
        <Segments
          label="Stars, at least"
          options={STARS}
          value={draft.minRating ?? 0}
          onChange={(n) => change({ minRating: n || null })}
        />
      </div>
    </div>
  );
}

function ByHand({ draft, change, choices }: Props) {
  if (choices.length === 0) {
    return (
      <p className="text-[0.8125rem] text-muted-foreground">
        No approved testimonials yet. Approve some first.
      </p>
    );
  }
  const full = draft.picked.length >= WALL_PICKED_MAX;
  return (
    <ul
      aria-label="Testimonials to show"
      className="m-0 grid max-h-72 list-none divide-y divide-divider overflow-y-auto rounded-sm border border-border p-0"
    >
      {choices.map((c) => {
        const on = draft.picked.includes(c.id);
        const from = c.rating
          ? `${c.rating} ${c.rating === 1 ? "star" : "stars"}`
          : c.post
            ? PLATFORM_NAMES[c.post.platform]
            : "";
        return (
          <li key={c.id}>
            {/* biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is Base UI's */}
            <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 text-[0.8125rem] hover:bg-muted/50">
              <Checkbox
                className="mt-0.5"
                checked={on}
                disabled={!on && full}
                onCheckedChange={(next) =>
                  change({
                    picked: next ? [...draft.picked, c.id] : draft.picked.filter((x) => x !== c.id),
                  })
                }
              />
              <span className="grid min-w-0">
                <span className="truncate font-medium">
                  {c.name} <span className="font-normal text-muted-foreground">{from}</span>
                </span>
                <span className="truncate text-muted-foreground">{c.text}</span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

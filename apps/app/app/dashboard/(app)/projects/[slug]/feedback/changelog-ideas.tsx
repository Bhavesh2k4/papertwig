"use client";

import { POST_IDEAS_MAX } from "@papertwig/core/changelog-notice";
import { STATUS_LABELS } from "@papertwig/core/feedback";
import type { ShipIdea } from "@papertwig/db/changelog-dashboard";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { IdeaFinder } from "./idea-finder";
import { votesText } from "./idea-parts";

// The ideas a post ships: only the ones picked are listed, and more are found by searching,
// as a board can hold thousands. They go with the post's form as `ideaIds`.

export function ShippedIdeas({ projectId, linked }: { projectId: string; linked: ShipIdea[] }) {
  const [picked, setPicked] = useState(linked);
  const full = picked.length >= POST_IDEAS_MAX;
  const remove = (id: string) => setPicked((now) => now.filter((i) => i.id !== id));
  return (
    <>
      {picked.length > 0 ? (
        <ul aria-label="Ideas in this post" className="grid gap-0.5">
          {picked.map((i) => (
            <li key={i.id} className="flex items-start gap-2 text-[0.8125rem]">
              <input type="hidden" name="ideaIds" value={i.id} />
              <span className="min-w-0 flex-1 py-1 break-words">{i.title}</span>
              <span className="py-1 text-muted-foreground tabular-nums" title={votesText(i.votes)}>
                {i.votes.toLocaleString("en-US")}
                <span className="sr-only"> {i.votes === 1 ? "vote" : "votes"}</span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${i.title}`}
                onClick={() => remove(i.id)}
                className="-mr-1.5 grid size-7 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
              >
                <XIcon aria-hidden className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <FindIdeas
        projectId={projectId}
        picked={picked}
        full={full}
        onPick={(idea, on) => (on ? setPicked((now) => [...now, idea]) : remove(idea.id))}
      />
      {full ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          A post can have up to {POST_IDEAS_MAX}.
        </p>
      ) : null}
    </>
  );
}

/** "Add idea": a search over the board that stays open, so several can be ticked. */
function FindIdeas({
  projectId,
  picked,
  full,
  onPick,
}: {
  projectId: string;
  picked: ShipIdea[];
  full: boolean;
  onPick: (idea: ShipIdea, on: boolean) => void;
}) {
  return (
    <Popover>
      <PopoverTrigger className="inline-flex h-8 cursor-pointer items-center gap-1.5 justify-self-start rounded-sm border border-border bg-card px-3 text-[0.8125rem] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11">
        <PlusIcon aria-hidden className="size-3.5" />
        Add idea
      </PopoverTrigger>
      <PopoverContent
        align="end"
        data-tool="feedback"
        aria-label="Add ideas"
        className="w-88 max-w-[calc(100vw-2rem)] gap-0 rounded-sm p-0"
      >
        <IdeaFinder projectId={projectId} label="Find an idea">
          {(i) => {
            const on = picked.some((p) => p.id === i.id);
            return (
              <Label className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 font-normal hover:bg-muted/60">
                <Checkbox
                  checked={on}
                  disabled={!on && full}
                  onCheckedChange={(next) => onPick(i, next)}
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm leading-snug break-words">{i.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {STATUS_LABELS[i.status]} · {votesText(i.votes)}
                  </span>
                </span>
              </Label>
            );
          }}
        </IdeaFinder>
      </PopoverContent>
    </Popover>
  );
}

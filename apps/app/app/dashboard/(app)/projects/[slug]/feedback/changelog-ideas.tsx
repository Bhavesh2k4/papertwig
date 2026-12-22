"use client";

import { POST_IDEAS_MAX } from "@papertwig/core/changelog-notice";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { type ReactNode, useId, useState } from "react";
import { FieldError } from "./idea-forms";

// The post editor's "Shipped ideas" (Phase 7 slice 7): ticks the board's ideas the post
// shipped, up to POST_IDEAS_MAX, with a box to find one by its title. Ticked ideas stay on
// top whatever the filter. They go with the post's form as `ideaIds`; publishing marks them
// shipped, and `notice` says who is emailed.

export type PickableIdea = { id: string; title: string; votes: number };

export function ShippedIdeas({
  ideas,
  linked,
  error,
  notice,
}: {
  ideas: PickableIdea[];
  linked: string[];
  error?: string | undefined;
  notice: ReactNode;
}) {
  const [picked, setPicked] = useState<string[]>(linked);
  const [query, setQuery] = useState("");
  const id = useId();
  const full = picked.length >= POST_IDEAS_MAX;
  const q = query.trim().toLowerCase();
  const shown = [
    ...ideas.filter((i) => picked.includes(i.id)),
    ...ideas.filter((i) => !picked.includes(i.id) && i.title.toLowerCase().includes(q)),
  ];

  return (
    <fieldset className="grid min-w-0 gap-2" aria-describedby={`${id}-hint`}>
      <legend className="mb-1 text-sm font-medium">Shipped ideas</legend>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Ideas from the board this post delivers. Publishing marks them Shipped.
      </p>
      {ideas.length === 0 ? (
        <p className="text-sm text-muted-foreground">No ideas on the board yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor={`${id}-find`} className="sr-only">
              Find an idea
            </Label>
            <Input
              id={`${id}-find`}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find an idea"
              className="max-w-xs"
            />
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {picked.length} of {POST_IDEAS_MAX}
            </p>
          </div>
          <ul className="grid max-h-72 gap-0.5 overflow-y-auto rounded-lg border border-border p-1.5">
            {shown.length === 0 ? (
              <li className="px-2 py-2 text-sm text-muted-foreground">No idea matches.</li>
            ) : (
              shown.map((i) => {
                const on = picked.includes(i.id);
                return (
                  <li key={i.id}>
                    <Label className="flex min-h-11 items-center gap-2.5 rounded-md px-2 font-normal hover:bg-muted/60">
                      <Checkbox
                        checked={on}
                        disabled={!on && full}
                        onCheckedChange={(next) =>
                          setPicked((now) =>
                            next ? [...now, i.id] : now.filter((x) => x !== i.id),
                          )
                        }
                      />
                      <span className="min-w-0 flex-1 break-words">{i.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {i.votes} {i.votes === 1 ? "vote" : "votes"}
                      </span>
                    </Label>
                  </li>
                );
              })
            )}
          </ul>
        </>
      )}
      {picked.map((x) => (
        <input key={x} type="hidden" name="ideaIds" value={x} />
      ))}
      <FieldError id={`${id}-error`} error={error} />
      {notice}
    </fieldset>
  );
}

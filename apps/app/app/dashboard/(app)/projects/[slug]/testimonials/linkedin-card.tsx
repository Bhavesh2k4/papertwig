"use client";

import { LINKEDIN_CARD, postCard } from "@papertwig/core/post-card";
import type { PostLink } from "@papertwig/core/testimonial-post";
import { Switch } from "@papertwig/ui/components/switch";
import { CardFrame } from "@papertwig/ui/post-frame";
import { useId, useState } from "react";

// LinkedIn's own card for the post (Phase 10; core post-card.ts), as walls will show it. It
// never says how tall it is, so its owner sets that once, here, beside the real one.

export function LinkedInCard({ link }: { link: PostLink }) {
  const id = useId();
  const [on, setOn] = useState(true);
  const [height, setHeight] = useState<number>(LINKEDIN_CARD.words);
  const card = postCard({ ...link, cardHeight: height }, false);
  return (
    <section aria-label="LinkedIn’s card" className="grid gap-3">
      <div className="flex min-h-9 items-center justify-between gap-3">
        <label htmlFor={`${id}-on`} className="text-sm font-medium">
          Show LinkedIn’s own card
        </label>
        <Switch id={`${id}-on`} size="xs" checked={on} onCheckedChange={setOn} />
      </div>
      {on && card ? (
        <>
          <label className="grid gap-1 text-sm">
            Drag until the whole card fits
            <input
              type="range"
              name="cardHeight"
              min={LINKEDIN_CARD.min}
              max={LINKEDIN_CARD.max}
              value={height}
              onChange={(e) => setHeight(Number(e.target.value))}
              className="h-11 w-full cursor-pointer accent-foreground"
            />
          </label>
          <div className="@container w-full max-w-[347px]">
            <CardFrame
              src={card.src}
              title="The post on LinkedIn"
              className="block w-full rounded-lg border-0 outline outline-border outline-dashed"
              style={{ height: card.height ?? undefined }}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            If it says “Page not found”, the post isn’t public. Switch this off to show the words
            above instead.
          </p>
        </>
      ) : null}
    </section>
  );
}

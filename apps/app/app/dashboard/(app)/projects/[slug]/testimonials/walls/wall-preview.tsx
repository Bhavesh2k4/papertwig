"use client";

import { type WallChoice, type WallDraft, wallShows } from "@papertwig/core/testimonial-wall";
import { cn } from "@papertwig/ui/lib/utils";
import { WallPaper, WallView } from "@papertwig/ui/wall";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { viewsText } from "./wall-looks";
import { Segments } from "./wall-segments";

type Size = "computer" | "phone";
const SIZES = [
  { value: "computer", name: <MonitorIcon aria-hidden className="size-3.5" />, title: "Computer" },
  { value: "phone", name: <SmartphoneIcon aria-hidden className="size-3.5" />, title: "Phone" },
] as const;

/** The narrowest a wall has two columns; a preview with less room is drawn smaller instead. */
const COMPUTER_PX = 640;

/** The wall as visitors get it, from the same parts (packages/ui wall/), before it is saved. */
export function WallPreview({
  draft,
  choices,
  projectName,
  views,
  badge,
}: {
  draft: WallDraft;
  choices: WallChoice[];
  projectName: string;
  views: number;
  badge: boolean;
}) {
  const [size, setSize] = useState<Size>("computer");
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(COMPUTER_PX);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => entry && setRoom(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const small = size === "computer" && room > 0 && room < COMPUTER_PX;
  return (
    <section aria-label="Preview" className="min-w-0 bg-background p-4 lg:p-6">
      <div ref={box} className="sticky top-18 grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[0.8125rem] text-muted-foreground tabular-nums">{viewsText(views)}</p>
          <Segments label="Preview" options={SIZES} value={size} onChange={setSize} />
        </div>
        <div
          className={cn(
            "mx-auto w-full overflow-hidden rounded-sm border border-border",
            size === "phone" && "max-w-[390px]",
          )}
          style={small ? { width: COMPUTER_PX, zoom: room / COMPUTER_PX } : undefined}
        >
          <WallPaper theme={draft.theme} projectName={projectName} badge={badge}>
            <WallView
              wall={{
                state: "open",
                layout: draft.layout,
                theme: draft.theme,
                projectName,
                cards: wallShows(draft, choices),
              }}
              photos="/dashboard/avatars"
            />
          </WallPaper>
        </div>
      </div>
    </section>
  );
}

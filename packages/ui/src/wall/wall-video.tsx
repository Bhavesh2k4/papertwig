"use client";

import {
  VIDEO_PROVIDER_NAMES,
  type Video,
  videoPageUrl,
  videoPlayerUrl,
} from "@papertwig/core/testimonial-video";
import { ArrowUpRightIcon, PlayIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

// A testimonial's video on a wall (Phase 8 slice 8). Until the visitor presses play it is
// a panel of ours: nothing is requested from YouTube or Loom, so a view tells them
// nothing. Pressing play puts the provider's player in its place (YouTube's
// privacy-enhanced host), started at once and focused. The player is sandboxed, so it
// cannot move the page, and sends the referrer YouTube needs (it refuses embeds without).
// A link to the video's own page stays below, for when the player cannot play it.

export function WallVideo({ video, name }: { video: Video; name: string }) {
  const [playing, setPlaying] = useState(false);
  const player = useRef<HTMLIFrameElement>(null);
  const provider = VIDEO_PROVIDER_NAMES[video.provider];
  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);
  return (
    <div className="grid gap-1.5">
      <div className="relative aspect-video overflow-hidden rounded-lg bg-muted">
        {playing ? (
          <iframe
            ref={player}
            src={videoPlayerUrl(video)}
            title={`${name}'s video on ${provider}`}
            className="absolute inset-0 size-full border-0"
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 grid cursor-pointer place-content-center justify-items-center gap-2 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-md transition-transform group-hover:scale-105 motion-reduce:transition-none">
              <PlayIcon aria-hidden className="size-6 fill-current translate-x-0.5" />
            </span>
            <span className="grid justify-items-center text-sm">
              <span className="font-medium">
                Play video<span className="sr-only"> from {name}</span>
              </span>
              <span className="text-muted-foreground">on {provider}</span>
            </span>
          </button>
        )}
      </div>
      <a
        href={videoPageUrl(video)}
        target="_blank"
        rel="nofollow noopener noreferrer ugc"
        className="inline-flex min-h-11 items-center gap-0.5 justify-self-end rounded-sm text-sm text-muted-foreground underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        Watch on {provider}
        <ArrowUpRightIcon aria-hidden className="size-3.5" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </div>
  );
}

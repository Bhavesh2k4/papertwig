"use client";

import { X_FRAME_ORIGIN, xFrameHeight } from "@papertwig/core/x-embed";
import { cn } from "cn";
import { type ReactNode, useEffect, useRef, useState } from "react";

// X's own card for a post on a wall (Phase 10; core x-embed.ts). Our card with the post's
// words and link shows first, and stays when X can't be reached, is blocked by the visitor's
// browser, or no longer has the post. X's frame is asked for only when the visitor scrolls
// near it, and takes our card's place once it says how tall it is. It is sealed, and none of
// X's code runs in our page.

export function XPost({
  src,
  name,
  className,
  children,
}: {
  src: string;
  name: string;
  className?: string;
  /** Our own card. */
  children: ReactNode;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // After mounting, so its first message is never missed.
  const [mounted, setMounted] = useState(false);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== X_FRAME_ORIGIN || e.source !== frame.current?.contentWindow) return;
      const said = xFrameHeight(e.data);
      if (said !== null) setHeight(said);
    };
    window.addEventListener("message", hear);
    setMounted(true);
    return () => window.removeEventListener("message", hear);
  }, []);
  const waiting = height === null;
  return (
    <div className={cn("relative", className)}>
      {waiting ? children : null}
      {mounted ? (
        <iframe
          ref={frame}
          src={src}
          title={`${name}'s post on X`}
          loading="lazy"
          inert={waiting}
          className={cn("w-full border-0", waiting ? "absolute inset-0 -z-10 opacity-0" : "block")}
          style={waiting ? undefined : { height }}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        />
      ) : null}
    </div>
  );
}

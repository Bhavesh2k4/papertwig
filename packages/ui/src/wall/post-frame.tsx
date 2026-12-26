"use client";

import { cardHeight, type PostCard } from "@papertwig/core/post-card";
import { cn } from "cn";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";

// A platform's own card for a post on a wall (Phase 10; core post-card.ts). Our card with the
// post's words and link shows first, and stays when the platform can't be reached, is blocked
// by the visitor's browser, or no longer has the post. Its frame is asked for only when the
// visitor scrolls near it, and takes our card's place once it says how tall it is. LinkedIn's
// never says anything, so it takes its place when it has loaded, whatever it loaded, with the
// link to the post kept below.

/** Sealed: none of the platform's code runs in our page, and nor does the visitor's sign-in. */
export function CardFrame(props: ComponentProps<"iframe">) {
  return (
    <iframe
      {...props}
      // The frame gets no cookies, where the browser knows this (Chrome). Not in React's types,
      // and React drops it unless it's `true`.
      {...{ credentialless: true }}
      referrerPolicy="no-referrer"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    />
  );
}

export function PostFrame({
  card,
  title,
  link,
  className,
  children,
}: {
  card: PostCard;
  title: string;
  /** Below a card that can't say it failed. */
  link: ReactNode;
  className?: string;
  /** Our own card. */
  children: ReactNode;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // After mounting, so its first message is never missed.
  const [mounted, setMounted] = useState(false);
  const [said, setSaid] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== card.origin || e.source !== frame.current?.contentWindow) return;
      const height = cardHeight(e.data);
      if (height !== null) setSaid(height);
    };
    window.addEventListener("message", hear);
    setMounted(true);
    return () => window.removeEventListener("message", hear);
  }, [card.origin]);
  const height = card.height ?? said;
  const waiting = card.height === null ? said === null : !loaded;
  return (
    <div className={cn("@container relative", className)}>
      {waiting ? children : null}
      {mounted ? (
        <CardFrame
          ref={frame}
          src={card.src}
          title={title}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          inert={waiting}
          className={cn("w-full border-0", waiting ? "absolute inset-0 -z-10 opacity-0" : "block")}
          {...(waiting || height === null ? {} : { style: { height, borderRadius: card.corners } })}
        />
      ) : null}
      {!waiting && card.height !== null ? link : null}
    </div>
  );
}

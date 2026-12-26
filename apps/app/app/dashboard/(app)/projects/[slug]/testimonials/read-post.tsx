"use client";

import { isReadablePost } from "@papertwig/core/read-post";
import { initialsOf } from "@papertwig/core/testimonial";
import { postLink, type ReadPostResponse } from "@papertwig/core/testimonial-post";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { VerifiedMark } from "@papertwig/ui/verified-mark";
import { useEffect, useState } from "react";
import { postedDay } from "./post-source";

// A Bluesky or X post filled in from its link (Phase 10). It is shown, not put into fields:
// nobody can change it. The server reads it again when it is added.

/** Typing a link shouldn't ask for each letter. */
const WAIT_MS = 400;
type Read = { link: string; answer: ReadPostResponse };

/**
 * What its platform says of the link: null for a post we can't read (typed in instead),
 * "reading" until it answers. `again` asks once more.
 */
export function useReadPost(raw: string): {
  post: ReadPostResponse | "reading" | null;
  again: () => void;
} {
  const link = postLink(raw)?.url ?? "";
  const readable = isReadablePost(link);
  const [read, setRead] = useState<Read | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `read` cleared by again() asks again
  useEffect(() => {
    if (!readable || read?.link === link) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      const answer = await ask(link, stop.signal);
      if (!stop.signal.aborted) setRead({ link, answer });
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [link, readable, read === null]);
  const post = !readable ? null : read?.link === link ? read.answer : "reading";
  return { post, again: () => setRead(null) };
}

async function ask(link: string, signal: AbortSignal): Promise<ReadPostResponse> {
  try {
    const res = await fetch("/api/posts/read", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ link }),
      signal,
    });
    return (await res.json()) as ReadPostResponse;
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}

export function FilledPost({ post }: { post: Extract<ReadPostResponse, { ok: true }>["post"] }) {
  return (
    <figure
      aria-label="The post"
      className="grid gap-3.5 rounded-sm border border-border bg-background p-4"
    >
      <blockquote className="max-h-60 overflow-y-auto text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
        {post.text}
      </blockquote>
      <figcaption className="flex min-w-0 items-center gap-3">
        {post.photo ? (
          <img src={post.photo} alt="" className="size-9 shrink-0 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-tool-soft text-[0.8125rem] font-semibold text-tool-ink"
          >
            {initialsOf(post.name)}
          </span>
        )}
        <span className="grid min-w-0 text-sm">
          <span className="truncate font-semibold">{post.name}</span>
          <span className="truncate text-[0.8125rem] text-muted-foreground">{post.handle}</span>
        </span>
      </figcaption>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <PlatformMark platform={post.platform} />
        <time dateTime={post.postedOn}>{postedDay(post.postedOn)}</time>
        <VerifiedMark platform={post.platform} />
      </p>
      {post.platform === "x" ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          Your walls show X’s own card, with their photo.
        </p>
      ) : null}
    </figure>
  );
}

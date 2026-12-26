"use client";

import { IDEA_REPLY_MAX } from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { useState } from "react";
import { LocalTime } from "../../../../local-time";
import { setReplyAction } from "./idea-actions";
import { PROBLEM, useSave } from "./use-save";

/** The project's reply, over the comments: written, edited, or removed. */
export function IdeaReply({
  projectId,
  projectName,
  ideaId,
  reply,
  isPublic,
}: {
  projectId: string;
  projectName: string;
  ideaId: string;
  reply: { text: string; at: Date } | null;
  /** On the board; else the reply waits with the idea. */
  isPublic: boolean;
}) {
  const { save, pending, error } = useSave();
  /** What is being typed; null while the saved reply is only shown. */
  const [text, setText] = useState<string | null>(null);
  const send = (words: string) =>
    save(setReplyAction, { projectId, ideaId, reply: words }, (ok) => ok && setText(null));

  if (reply && text === null) {
    return (
      <div
        className="grid gap-1 rounded-sm border border-border bg-background px-4 py-3"
        data-testid="owner-reply"
      >
        <p className="flex flex-wrap items-center gap-x-2 text-[0.8125rem] text-muted-foreground">
          <span className="font-semibold text-foreground">Your reply</span>
          <LocalTime at={reply.at} show="day" />
          {isPublic ? null : <span>Shows once the idea is on the board.</span>}
          <button
            type="button"
            onClick={() => setText(reply.text)}
            className="ml-auto cursor-pointer rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            Edit<span className="sr-only"> your reply</span>
          </button>
        </p>
        <p className="text-sm break-words whitespace-pre-line">{reply.text}</p>
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      <textarea
        aria-label="Your reply"
        value={text ?? ""}
        onChange={(e) => setText(e.target.value)}
        maxLength={IDEA_REPLY_MAX}
        placeholder={`Reply as ${projectName}. Everyone sees it on the board.`}
        aria-invalid={error ? true : undefined}
        className="field-sizing-content min-h-20 w-full resize-none rounded-sm border border-input bg-card px-3 py-2.5 text-sm outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring"
      />
      {error ? (
        <p role="alert" className={PROBLEM}>
          {error}
        </p>
      ) : null}
      {text !== null ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={pending || text.trim() === ""}
            aria-busy={pending}
            onClick={() => send(text)}
          >
            {pending ? "Saving…" : reply ? "Save" : "Reply"}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setText(null)}>
            Cancel
          </Button>
          {reply ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              className="ml-auto"
              onClick={() => send("")}
            >
              Remove reply
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

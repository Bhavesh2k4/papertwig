"use client";

import { Badge } from "@papertwig/ui/components/badge";
import { Button } from "@papertwig/ui/components/button";
import { useActionState, useState } from "react";
import { initialState } from "../../../../form-state";
import { deleteCommentAction, setCommentHiddenAction } from "./comment-actions";

// An idea's comments in the dashboard (Phase 7 slice 4b), newest first: who wrote each
// (name and address, which only the owner and members see), whether it shows, reports from
// visitors, and Hide / Show and Delete. Delete asks a second time.

export type DashboardComment = {
  id: string;
  body: string;
  name: string | null;
  email: string;
  confirmed: boolean;
  hidden: boolean;
  reports: number;
  /** Formatted on the server. */
  date: string;
  createdAt: string;
};

export function CommentList({
  projectId,
  comments,
}: {
  projectId: string;
  comments: DashboardComment[];
}) {
  if (comments.length === 0) {
    return <p className="text-sm text-muted-foreground">No comments yet.</p>;
  }
  return (
    <ul className="grid gap-3" data-testid="owner-comments">
      {comments.map((c) => (
        <li
          key={c.id}
          data-testid="owner-comment"
          className={`grid gap-2 rounded-lg border border-border p-3 ${c.hidden ? "bg-muted/50" : ""}`}
        >
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
            <span className="min-w-0 break-all">
              <span className="font-medium text-foreground">{c.name ?? "No name"}</span> · {c.email}
            </span>
            <time dateTime={c.createdAt}>{c.date}</time>
            <span>
              {!c.confirmed
                ? "Waiting for their email link"
                : c.hidden
                  ? "Hidden from the board"
                  : "Shown"}
            </span>
            {c.reports > 0 ? (
              <Badge variant="destructive" data-testid="comment-reports">
                Reported ({c.reports})
              </Badge>
            ) : null}
          </p>
          <p className="text-sm whitespace-pre-line break-words">{c.body}</p>
          <div className="flex flex-wrap gap-2">
            {c.confirmed ? <HideButton projectId={projectId} comment={c} /> : null}
            <DeleteButton projectId={projectId} commentId={c.id} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function HideButton({ projectId, comment }: { projectId: string; comment: DashboardComment }) {
  const [state, action, pending] = useActionState(setCommentHiddenAction, initialState);
  return (
    <form action={action} className="contents">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="commentId" value={comment.id} />
      <input type="hidden" name="hidden" value={comment.hidden ? "0" : "1"} />
      <Button type="submit" size="sm" variant="outline" disabled={pending} aria-busy={pending}>
        {comment.hidden ? "Show" : "Hide"}
      </Button>
      <Problem message={state.message} />
    </form>
  );
}

function DeleteButton({ projectId, commentId }: { projectId: string; commentId: string }) {
  const [state, action, pending] = useActionState(deleteCommentAction, initialState);
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
        Delete…
      </Button>
    );
  }
  return (
    <form
      action={action}
      aria-label="Confirm the delete"
      className="flex basis-full flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 p-3"
    >
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="commentId" value={commentId} />
      <p className="basis-full text-sm">Delete this comment? This can’t be undone.</p>
      <Button type="submit" size="sm" variant="destructive" disabled={pending} aria-busy={pending}>
        {pending ? "Deleting…" : "Delete"}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        onClick={() => setAsking(false)}
      >
        Cancel
      </Button>
      <Problem message={state.message} />
    </form>
  );
}

function Problem({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="basis-full text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

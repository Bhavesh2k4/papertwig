"use client";

import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import { useState } from "react";
import { LocalTime } from "../../../../local-time";
import { deleteCommentAction, setCommentHiddenAction } from "./comment-actions";
import { PROBLEM, useSave } from "./use-save";

// An idea's comments in the dashboard, newest first: who wrote each (name and address, which
// only the owner and members see), whether it shows, reports from visitors, and Hide / Show
// and Delete, which asks first.

export type DashboardComment = {
  id: string;
  body: string;
  name: string | null;
  email: string;
  confirmed: boolean;
  hidden: boolean;
  reports: number;
  createdAt: Date;
};

const WORD =
  "relative cursor-pointer rounded-sm underline underline-offset-4 outline-none after:absolute after:-inset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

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
    <ul className="divide-y divide-divider" data-testid="owner-comments">
      {comments.map((c) => (
        <Comment key={c.id} projectId={projectId} comment={c} />
      ))}
    </ul>
  );
}

function Comment({ projectId, comment: c }: { projectId: string; comment: DashboardComment }) {
  const { save, pending, error } = useSave();
  const [asking, setAsking] = useState(false);
  const who = c.name ?? "No name";
  return (
    <li data-testid="owner-comment" className="grid gap-1 py-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.8125rem] text-muted-foreground">
        <span className="font-semibold break-words text-foreground">{who}</span>
        <span className="break-all">{c.email}</span>
        <LocalTime at={c.createdAt} show="day" />
        {c.reports > 0 ? (
          <span data-testid="comment-reports" className="font-medium text-destructive">
            {c.reports} {c.reports === 1 ? "report" : "reports"}
          </span>
        ) : null}
        {c.confirmed ? c.hidden ? <span>Hidden</span> : null : <span>Not confirmed</span>}
        <span className="ml-auto flex gap-4">
          {c.confirmed ? (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                save(setCommentHiddenAction, {
                  projectId,
                  commentId: c.id,
                  hidden: c.hidden ? "0" : "1",
                })
              }
              className={WORD}
            >
              {c.hidden ? "Show" : "Hide"}
              <span className="sr-only"> the comment of {who}</span>
            </button>
          ) : null}
          <button type="button" disabled={pending} onClick={() => setAsking(true)} className={WORD}>
            Delete<span className="sr-only"> the comment of {who}</span>
          </button>
        </span>
      </div>
      <p
        className={`text-sm break-words whitespace-pre-line ${c.hidden ? "text-muted-foreground" : ""}`}
      >
        {c.body}
      </p>
      {error ? (
        <p role="alert" className={PROBLEM}>
          {error}
        </p>
      ) : null}
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this comment?</DialogTitle>
            <DialogDescription>It cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setAsking(false);
                save(deleteCommentAction, { projectId, commentId: c.id });
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

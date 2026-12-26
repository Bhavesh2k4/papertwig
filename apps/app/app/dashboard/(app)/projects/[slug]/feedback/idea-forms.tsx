"use client";

import { Button } from "@papertwig/ui/components/button";
import { useActionState, useState } from "react";
import { type FormState, initialState } from "../../../../form-state";
import { mergeIdeaAction } from "./idea-actions";

// Parts the forms here share, and the merge under a waiting idea. Each form posts the
// project's and the idea's ids; the actions find both in the session's workspace.

export type Ids = { projectId: string; ideaId: string };

export function Hidden({ projectId, ideaId }: Partial<Ids>) {
  return (
    <>
      {projectId ? <input type="hidden" name="projectId" value={projectId} /> : null}
      {ideaId ? <input type="hidden" name="ideaId" value={ideaId} /> : null}
    </>
  );
}

export function Saved({
  state,
  pending,
  text,
}: {
  state: FormState;
  pending: boolean;
  text: string;
}) {
  return state.status === "done" && !pending ? (
    <p role="status" className="text-sm text-muted-foreground">
      {text}
    </p>
  ) : null;
}

export function FieldError({ id, error }: { id: string; error: string | undefined }) {
  return error ? (
    <p id={id} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

/**
 * Under a waiting idea: the one on the board its title looks like. Only the owner merges,
 * after a second click, as there is no unmerge.
 */
export function MergeHint({
  projectId,
  ideaId,
  target,
  votes,
}: Ids & { target: { id: string; title: string }; votes: string }) {
  const [state, action, pending] = useActionState(mergeIdeaAction, initialState);
  const [asking, setAsking] = useState(false);
  return (
    <div data-testid="likely-duplicate" className="grid gap-2">
      {asking ? (
        <form
          action={action}
          aria-label="Confirm the merge"
          className="grid gap-2 rounded-sm border border-border bg-muted/50 p-3"
        >
          <Hidden projectId={projectId} ideaId={ideaId} />
          <input type="hidden" name="targetId" value={target.id} />
          <p className="text-sm">
            Merge into “<span className="break-words">{target.title}</span>”? Its votes and comments
            move there, each person counted once. It cannot be undone.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
              {pending ? "Merging…" : "Merge"}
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
          </div>
        </form>
      ) : (
        <p className="text-[0.8125rem] text-muted-foreground">
          Looks like <span className="font-medium break-words text-foreground">{target.title}</span>
          , {votes}.{" "}
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="cursor-pointer rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Merge<span className="sr-only"> into {target.title}</span>
          </button>
        </p>
      )}
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

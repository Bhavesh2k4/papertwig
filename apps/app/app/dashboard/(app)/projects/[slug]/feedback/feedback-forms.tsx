"use client";

import { Button } from "@papertwig/ui/components/button";
import { useActionState } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import { openBoardAction, setIdeaStatusAction } from "./actions";

// The Feedback page's forms (Phase 7 slice 1a). Each posts the project's id; the actions
// find the project in the session's workspace.

export function OpenBoardForm({ projectId, label }: { projectId: string; label: string }) {
  const [state, action, pending] = useActionState(openBoardAction, initialState);
  return (
    <form action={action} className="mt-6 grid justify-items-center gap-3">
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <Button type="submit" disabled={pending} aria-busy={pending}>
        {pending ? "Opening…" : label}
      </Button>
    </form>
  );
}

/** Approve or decline one idea. */
export function IdeaDecision({
  projectId,
  ideaId,
  title,
  approve,
  decline,
}: {
  projectId: string;
  ideaId: string;
  title: string;
  approve: boolean;
  decline: boolean;
}) {
  const [state, action, pending] = useActionState(setIdeaStatusAction, initialState);
  return (
    <form action={action} className="grid justify-items-end gap-2">
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="ideaId" value={ideaId} />
      <div className="flex flex-wrap justify-end gap-2">
        {approve ? (
          <Button type="submit" name="status" value="open" size="sm" disabled={pending}>
            Approve<span className="sr-only"> {title}</span>
          </Button>
        ) : null}
        {decline ? (
          <Button
            type="submit"
            name="status"
            value="declined"
            variant="outline"
            size="sm"
            disabled={pending}
          >
            Decline<span className="sr-only"> {title}</span>
          </Button>
        ) : null}
      </div>
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

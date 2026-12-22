"use client";

import {
  BOARD_IDEA_STATUSES,
  type BoardIdeaStatus,
  IDEA_REPLY_MAX,
  STATUS_LABELS,
} from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useActionState, useId, useState } from "react";
import { FormError } from "../../../../form-error";
import { type FormState, initialState } from "../../../../form-state";
import { NativeSelect } from "../../../forms/native-select";
import { setIdeaStatusAction } from "./actions";
import { mergeIdeaAction, setReplyAction } from "./idea-actions";

// The owner's tools on an idea (Phase 7 slice 3). Each form posts the project's and the
// idea's ids; the actions find both in the session's workspace. The customer forms are in
// customer-forms.tsx.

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

/** The official reply: written, edited, or removed (an empty save removes it too). */
export function ReplyForm({ projectId, ideaId, reply }: Ids & { reply: string | null }) {
  const [state, action, pending] = useActionState(setReplyAction, initialState);
  const id = useId();
  const error = state.fields?.reply;
  return (
    <form action={action} className="grid gap-3">
      <FormError message={state.message} />
      <Hidden projectId={projectId} ideaId={ideaId} />
      <Label htmlFor={id}>Official reply</Label>
      <Textarea
        id={id}
        name="reply"
        maxLength={IDEA_REPLY_MAX}
        defaultValue={state.status === "error" ? state.values?.reply : (reply ?? "")}
        placeholder="Thanks! This is planned for the next release."
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Shown under the idea on the board as the project's reply, with today's date. Plain text.
      </p>
      <FieldError id={`${id}-error`} error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : reply ? "Save reply" : "Post reply"}
        </Button>
        {reply ? (
          <Button
            type="submit"
            variant="ghost"
            disabled={pending}
            onClick={(e) => {
              const area = e.currentTarget.form?.elements.namedItem("reply");
              if (area instanceof HTMLTextAreaElement) area.value = "";
            }}
          >
            Remove reply
          </Button>
        ) : null}
        <Saved state={state} pending={pending} text="Saved." />
      </div>
    </form>
  );
}

/**
 * Merges this idea into `target`, after a second click: there is no unmerge. `label` is
 * the first button's text.
 */
function MergeConfirm({
  projectId,
  ideaId,
  target,
  label,
  disabled,
}: Ids & { target: { id: string; title: string } | null; label: string; disabled?: boolean }) {
  const [state, action, pending] = useActionState(mergeIdeaAction, initialState);
  const [asking, setAsking] = useState(false);
  return (
    <div className="grid gap-2">
      {asking && target ? (
        <form
          action={action}
          aria-label="Confirm the merge"
          className="grid gap-2 rounded-lg border border-border bg-muted/50 p-3"
        >
          <Hidden projectId={projectId} ideaId={ideaId} />
          <input type="hidden" name="targetId" value={target.id} />
          <p className="text-sm">
            Merge into “<span className="break-words">{target.title}</span>”? Its votes move there,
            each person counted once. This can’t be undone.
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
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="justify-self-start"
          disabled={disabled || !target}
          onClick={() => setAsking(true)}
        >
          {label}
        </Button>
      )}
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}

/** "Merge into this" beside a likely duplicate in the approval queue. */
export function MergeIntoButton({
  projectId,
  ideaId,
  target,
}: Ids & { target: { id: string; title: string } }) {
  return (
    <MergeConfirm projectId={projectId} ideaId={ideaId} target={target} label="Merge into this" />
  );
}

/** Pick an idea on the board to merge this one into. */
export function MergeForm({
  projectId,
  ideaId,
  targets,
}: Ids & { targets: { id: string; title: string; votes: number }[] }) {
  const id = useId();
  const [targetId, setTargetId] = useState("");
  const target = targets.find((t) => t.id === targetId) ?? null;
  if (targets.length === 0) {
    return <p className="text-sm text-muted-foreground">No other idea is on the board yet.</p>;
  }
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor={id}>Merge into</Label>
        <NativeSelect
          id={id}
          value={targetId}
          onChange={(e) => setTargetId(e.currentTarget.value)}
          aria-describedby={`${id}-hint`}
        >
          <option value="">Choose an idea on the board</option>
          {targets.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title} ({t.votes} {t.votes === 1 ? "vote" : "votes"})
            </option>
          ))}
        </NativeSelect>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          For a duplicate: this idea leaves the board and its votes join the other one. There is no
          unmerge.
        </p>
      </div>
      <MergeConfirm
        key={targetId}
        projectId={projectId}
        ideaId={ideaId}
        target={target}
        label="Merge…"
      />
    </div>
  );
}

/**
 * Where an idea on the board stands (slice 5): open, planned, in progress or shipped. The
 * last three show on the board's roadmap; shipped ideas leave the Ideas tab and take no
 * more votes.
 */
export function StatusForm({ projectId, ideaId, status }: Ids & { status: BoardIdeaStatus }) {
  const id = useId();
  const [state, action, pending] = useActionState(setIdeaStatusAction, initialState);
  const [chosen, setChosen] = useState<string>(status);
  return (
    <form action={action} className="grid gap-2">
      <Hidden projectId={projectId} ideaId={ideaId} />
      <Label htmlFor={id}>Status</Label>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect
          id={id}
          name="status"
          value={chosen}
          onChange={(e) => setChosen(e.currentTarget.value)}
          aria-describedby={`${id}-hint`}
          className="w-auto"
        >
          {BOARD_IDEA_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" size="sm" disabled={pending || chosen === status} aria-busy={pending}>
          {pending ? "Saving…" : "Save status"}
        </Button>
        <Saved state={state} pending={pending} text="Saved." />
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Planned, In progress and Shipped show on the board’s roadmap. A shipped idea leaves the
        Ideas tab and takes no more votes.
      </p>
      {state.message ? (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

"use client";

import { CATEGORY_NAME_MAX } from "@papertwig/core/feedback";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Switch } from "@papertwig/ui/components/switch";
import { type ReactNode, useActionState, useId } from "react";
import { FormError } from "../../../../form-error";
import { initialState } from "../../../../form-state";
import {
  addCategoryAction,
  openBoardAction,
  removeCategoryAction,
  renameCategoryAction,
  saveBoardSettingsAction,
  saveDigestsAction,
  setIdeaStatusAction,
} from "./actions";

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

/** Approve and/or decline one idea, by its group. */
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
        {approve ? (
          <Button type="submit" name="status" value="open" size="sm" disabled={pending}>
            Approve<span className="sr-only"> {title}</span>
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

export function BoardSettingsForm({
  projectId,
  enabled,
  allowNewIdeas,
}: {
  projectId: string;
  enabled: boolean;
  allowNewIdeas: boolean;
}) {
  const [state, action, pending] = useActionState(saveBoardSettingsAction, initialState);
  return (
    <form action={action} className="grid gap-5">
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <SwitchRow
        name="enabled"
        label="Board is open"
        hint="Off: the board's page is not found. Nothing is deleted."
        checked={enabled}
      />
      <SwitchRow
        name="allowNewIdeas"
        label="Take new ideas"
        hint="Off: people see the board but can't suggest ideas."
        checked={allowNewIdeas}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {state.status === "done" && !pending ? (
          <p role="status" className="text-sm text-muted-foreground">
            Saved.
          </p>
        ) : null}
      </div>
    </form>
  );
}

/** The board's weekly email (slice 8); `note` says when it goes, and how the last one went. */
export function DigestForm({
  projectId,
  on,
  allowed,
  note,
}: {
  projectId: string;
  on: boolean;
  /** A paid plan; else only switching off saves. */
  allowed: boolean;
  note: ReactNode;
}) {
  const [state, action, pending] = useActionState(saveDigestsAction, initialState);
  return (
    <form action={action} className="grid gap-4">
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <SwitchRow
        name="digestsOn"
        label="Weekly email to voters"
        hint="Mondays: the week's new posts, and the ideas each person follows that moved. Only to people who voted, commented or suggested, and confirmed their email."
        checked={on}
        disabled={!allowed && !on}
      />
      {note}
      {allowed || on ? (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending} aria-busy={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
          {state.status === "done" && !pending ? (
            <p role="status" className="text-sm text-muted-foreground">
              Saved.
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

function SwitchRow({
  name,
  label,
  hint,
  checked,
  disabled,
}: {
  name: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        id={id}
        name={name}
        defaultChecked={checked}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
      />
    </div>
  );
}

export function AddCategoryForm({ projectId }: { projectId: string }) {
  const [state, action, pending] = useActionState(addCategoryAction, initialState);
  const error = state.fields?.name;
  return (
    <form action={action} className="grid gap-2">
      <FormError message={state.message} />
      <input type="hidden" name="projectId" value={projectId} />
      <Label htmlFor="category-new">New category</Label>
      <div className="flex flex-wrap gap-3">
        <Input
          id="category-new"
          name="name"
          required
          maxLength={CATEGORY_NAME_MAX}
          placeholder="Mobile app"
          autoComplete="off"
          defaultValue={state.status === "error" ? state.values?.name : ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "category-new-error" : undefined}
          className="min-w-0 flex-[1_1_220px]"
        />
        <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
          {pending ? "Adding…" : "Add category"}
        </Button>
      </div>
      {error ? (
        <p id="category-new-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function CategoryRow({
  projectId,
  id,
  name,
}: {
  projectId: string;
  id: string;
  name: string;
}) {
  const [renamed, rename, renaming] = useActionState(renameCategoryAction, initialState);
  const [removed, remove, removing] = useActionState(removeCategoryAction, initialState);
  const inputId = useId();
  const error = renamed.fields?.name ?? renamed.message ?? removed.message;
  return (
    <li className="grid gap-2 px-[18px] py-3">
      <div className="flex flex-wrap items-center gap-3">
        <form action={rename} className="flex min-w-0 flex-[1_1_260px] gap-2">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="categoryId" value={id} />
          <label htmlFor={inputId} className="sr-only">
            Name of category {name}
          </label>
          <Input
            id={inputId}
            name="name"
            required
            maxLength={CATEGORY_NAME_MAX}
            defaultValue={name}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" disabled={renaming} aria-busy={renaming}>
            Rename<span className="sr-only"> {name}</span>
          </Button>
        </form>
        <form action={remove}>
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="categoryId" value={id} />
          <Button type="submit" variant="ghost" disabled={removing} aria-busy={removing}>
            Remove<span className="sr-only"> {name}</span>
          </Button>
        </form>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  );
}

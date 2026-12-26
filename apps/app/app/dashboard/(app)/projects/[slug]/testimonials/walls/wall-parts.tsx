"use client";

import { WALL_SLUG_MAX } from "@papertwig/core/testimonial-wall";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { useActionState, useId, useState } from "react";
import { SettingRow } from "../../../../../(builder)/forms/[formId]/builder/setting-row";
import { FormError } from "../../../../../form-error";
import { initialState } from "../../../../../form-state";
import { deleteWallAction, moveWallAction } from "./wall-actions";

// The two settings of a wall that never save by themselves: its address, and deleting it.

/** The end of the wall's link. Its own button: a move breaks the links already given out. */
export function WallAddress({
  projectId,
  wallId,
  slug,
}: {
  projectId: string;
  wallId: string;
  slug: string;
}) {
  const id = useId();
  const [value, setValue] = useState(slug);
  const [state, action, pending] = useActionState(moveWallAction, initialState);
  const changed = value.trim() !== slug;
  const error = changed && state.status === "error" ? state.message : undefined;
  return (
    <SettingRow
      label="Address"
      htmlFor={id}
      note="Changing it breaks the old link and code."
      noteId={`${id}-note`}
    >
      <form action={action} noValidate className="grid gap-1.5">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="wallId" value={wallId} />
        <div className="flex gap-2">
          <Input
            id={id}
            name="slug"
            value={value}
            maxLength={WALL_SLUG_MAX}
            onChange={(e) => setValue(e.currentTarget.value.toLowerCase())}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 font-mono"
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-note${error ? ` ${id}-error` : ""}`}
          />
          {changed ? (
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? "Changing…" : "Change"}
            </Button>
          ) : null}
        </div>
        {error ? (
          <p id={`${id}-error`} role="alert" className="text-[0.8125rem] text-destructive">
            {error}
          </p>
        ) : null}
      </form>
    </SettingRow>
  );
}

/** Deletes the wall, after asking once. */
export function DeleteWall({
  projectId,
  projectSlug,
  wallId,
}: {
  projectId: string;
  projectSlug: string;
  wallId: string;
}) {
  const [state, action, pending] = useActionState(deleteWallAction, initialState);
  const [asking, setAsking] = useState(false);
  return (
    <div className="border-t border-border px-3 py-2.5">
      {asking ? (
        <form action={action} aria-label="Confirm the delete" className="grid gap-3 p-2">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="projectSlug" value={projectSlug} />
          <input type="hidden" name="wallId" value={wallId} />
          <p className="text-sm">
            Delete this wall? Its page and code stop showing it. The testimonials stay.
          </p>
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              disabled={pending}
              aria-busy={pending}
            >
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
          </div>
          <FormError message={state.message} />
        </form>
      ) : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
          Delete wall…
        </Button>
      )}
    </div>
  );
}

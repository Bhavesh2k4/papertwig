"use client";

import { PLATFORM_NAMES, type SocialPlatform } from "@papertwig/core/testimonial-post";
import { WALL_PICKED_MAX } from "@papertwig/core/testimonial-wall";
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { useActionState, useState } from "react";
import { FormError } from "../../../../../form-error";
import { deleteWallAction } from "./wall-actions";
import { initialWallState } from "./wall-state";

// Parts of a wall's settings page (Phase 8 slice 7): the list to pick testimonials by hand,
// and deleting the wall.

export type Choice = {
  id: string;
  name: string;
  text: string;
  rating: number | null;
  platform: SocialPlatform | null;
};

export function FieldError({ id, error }: { id: string; error: string | undefined }) {
  return error ? (
    <p id={id} className="text-sm text-destructive">
      {error}
    </p>
  ) : null;
}

const excerpt = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}…` : text);

/** The project's approved testimonials, ticked to pick them (up to WALL_PICKED_MAX). */
export function HandPicked({
  id,
  choices,
  picked,
  setPicked,
  error,
}: {
  id: string;
  choices: Choice[];
  picked: string[];
  setPicked: (update: (now: string[]) => string[]) => void;
  error: string | undefined;
}) {
  if (choices.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
        No approved testimonials yet. Approve some first, then pick them here.
      </p>
    );
  }
  return (
    <div className="grid gap-2 rounded-lg border border-border p-2">
      <p id={`${id}-picked-hint`} className="px-2 pt-1 text-xs text-muted-foreground">
        {picked.length} of up to {WALL_PICKED_MAX} picked.
      </p>
      <ul
        className="grid max-h-96 gap-0.5 overflow-y-auto"
        aria-describedby={`${id}-picked-hint${error ? ` ${id}-picked-error` : ""}`}
      >
        {choices.map((c) => (
          <li key={c.id}>
            <Label className="flex min-h-11 items-start gap-3 rounded-md p-2 font-normal hover:bg-muted/60">
              <Checkbox
                className="mt-0.5"
                checked={picked.includes(c.id)}
                disabled={!picked.includes(c.id) && picked.length >= WALL_PICKED_MAX}
                onCheckedChange={(on) =>
                  setPicked((now) => (on ? [...now, c.id] : now.filter((x) => x !== c.id)))
                }
              />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">
                  {c.name}
                  <span className="font-normal text-muted-foreground">
                    {" · "}
                    {c.rating !== null
                      ? `${c.rating} ${c.rating === 1 ? "star" : "stars"}`
                      : c.platform
                        ? PLATFORM_NAMES[c.platform]
                        : ""}
                  </span>
                </span>
                <span className="text-sm break-words text-muted-foreground">{excerpt(c.text)}</span>
              </span>
            </Label>
          </li>
        ))}
      </ul>
      <FieldError id={`${id}-picked-error`} error={error} />
    </div>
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
  const [state, action, pending] = useActionState(deleteWallAction, initialWallState);
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(true)}>
        Delete wall…
      </Button>
    );
  }
  return (
    <form
      action={action}
      aria-label="Confirm the delete"
      className="grid justify-items-start gap-2 rounded-lg border border-border bg-muted/50 p-3"
    >
      <input type="hidden" name="projectId" value={projectId} />
      <input type="hidden" name="projectSlug" value={projectSlug} />
      <input type="hidden" name="wallId" value={wallId} />
      <p className="text-sm">
        Delete this wall? Its address and embeds stop showing it. The testimonials stay.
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
  );
}

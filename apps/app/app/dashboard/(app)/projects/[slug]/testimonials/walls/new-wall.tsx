"use client";

import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon } from "lucide-react";
import { useActionState, useId, useState } from "react";
import { initialState } from "../../../../../form-state";
import { createWallAction } from "./wall-actions";
import { CELL } from "./wall-looks";

/** New wall: asks only for its name, which also makes its address, then opens it. */
export function NewWall({
  projectId,
  projectSlug,
  strip,
}: {
  projectId: string;
  projectSlug: string;
  /** In the strip over the walls; otherwise a button on its own. */
  strip?: boolean;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [state, action, pending] = useActionState(createWallAction, initialState);
  const error = state.status === "error" ? state.message : undefined;
  return (
    <Popover>
      <PopoverTrigger
        className={strip ? cn(CELL, "border-l border-border") : buttonVariants({ size: "sm" })}
      >
        <PlusIcon aria-hidden className="size-3.5" /> New wall
      </PopoverTrigger>
      <PopoverContent
        align={strip ? "end" : "center"}
        className="w-80 max-w-[calc(100vw-2rem)] rounded-sm p-4"
      >
        <form action={action} noValidate className="grid gap-3">
          <input type="hidden" name="projectId" value={projectId} />
          <input type="hidden" name="projectSlug" value={projectSlug} />
          <div className="grid gap-1.5">
            <label htmlFor={id} className="text-[0.8125rem] font-medium">
              Name
            </label>
            <Input
              id={id}
              name="name"
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              maxLength={60}
              placeholder="Home page"
              autoComplete="off"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            />
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-[0.8125rem] text-destructive">
                {error}
              </p>
            ) : null}
          </div>
          <Button type="submit" size="sm" disabled={pending} aria-busy={pending}>
            {pending ? "Creating…" : "Create"}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

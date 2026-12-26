"use client";

import { STATUS_LABELS } from "@papertwig/core/feedback";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@papertwig/ui/components/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@papertwig/ui/components/popover";
import { useState } from "react";
import { mergeIdeaAction } from "./idea-actions";
import { IdeaFinder } from "./idea-finder";
import { votesText } from "./idea-parts";
import { PROBLEM, useSave } from "./use-save";

/** Merges this idea into another on the board: find it, then confirm, as there is no unmerge. */
export function MergeIdea({
  projectId,
  ideaId,
  asked,
}: {
  projectId: string;
  ideaId: string;
  /** Opened at once: they pressed Merge on the board. */
  asked: boolean;
}) {
  const { save, pending, error } = useSave();
  const [finding, setFinding] = useState(asked);
  const [target, setTarget] = useState<{ id: string; title: string } | null>(null);
  return (
    <>
      <Popover open={finding} onOpenChange={setFinding}>
        <PopoverTrigger className={buttonVariants({ variant: "outline", size: "sm" })}>
          Merge
        </PopoverTrigger>
        <PopoverContent
          align="end"
          data-tool="feedback"
          aria-label="Merge into"
          className="w-88 max-w-[calc(100vw-2rem)] gap-0 rounded-sm p-0"
        >
          <IdeaFinder projectId={projectId} label="Merge into which idea?" without={ideaId}>
            {(i) => (
              <button
                type="button"
                onClick={() => {
                  setTarget(i);
                  setFinding(false);
                }}
                className="grid w-full cursor-pointer gap-0.5 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="text-sm leading-snug break-words">{i.title}</span>
                <span className="text-xs text-muted-foreground">
                  {STATUS_LABELS[i.status]} · {votesText(i.votes)}
                </span>
              </button>
            )}
          </IdeaFinder>
        </PopoverContent>
      </Popover>
      <Dialog open={target !== null} onOpenChange={(open) => open || setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="break-words">Merge into “{target?.title}”?</DialogTitle>
            <DialogDescription>
              Its votes and comments move there, each person counted once. It cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {error ? (
            <p role="alert" className={PROBLEM}>
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              disabled={pending}
              aria-busy={pending}
              onClick={() =>
                target &&
                save(
                  mergeIdeaAction,
                  { projectId, ideaId, targetId: target.id },
                  (ok) => ok && setTarget(null),
                )
              }
            >
              {pending ? "Merging…" : "Merge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

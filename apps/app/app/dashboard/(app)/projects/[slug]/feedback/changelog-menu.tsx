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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { EllipsisIcon } from "lucide-react";
import { startTransition, useActionState, useState } from "react";
import { initialState } from "../../../../form-state";
import { deletePostAction, unpublishPostAction } from "./changelog-actions";

/** The rest a saved post can do: open it, take it back to a draft, or delete it. */
export function PostMenu({
  projectId,
  projectSlug,
  postId,
  viewUrl,
}: {
  projectId: string;
  projectSlug: string;
  postId: string;
  /** Its public page, while it is published. */
  viewUrl: string | null;
}) {
  const [taken, unpublish, unpublishing] = useActionState(unpublishPostAction, initialState);
  const [gone, remove, deleting] = useActionState(deletePostAction, initialState);
  const [asking, setAsking] = useState(false);
  const problem = taken.message ?? gone.message;

  function send(action: (data: FormData) => void) {
    const data = new FormData();
    data.set("projectId", projectId);
    data.set("projectSlug", projectSlug);
    data.set("postId", postId);
    startTransition(() => action(data));
  }

  return (
    <>
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More"
          disabled={unpublishing || deleting}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 pointer-coarse:size-11"
        >
          <EllipsisIcon aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {viewUrl ? (
            <>
              <DropdownMenuItem render={<a href={viewUrl} target="_blank" rel="noopener" />}>
                View post<span className="sr-only"> (opens in a new tab)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => send(unpublish)}>Unpublish</DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuItem variant="destructive" onClick={() => setAsking(true)}>
            Delete…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this post?</DialogTitle>
            <DialogDescription>It cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
            <Button
              variant="destructive"
              disabled={deleting}
              aria-busy={deleting}
              onClick={() => send(remove)}
            >
              {deleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

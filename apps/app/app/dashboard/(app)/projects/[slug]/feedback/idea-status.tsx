"use client";

import { BOARD_IDEA_STATUSES, BoardIdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import { buttonVariants } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { ChevronDownIcon, EllipsisIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { setIdeaStatusAction } from "./actions";
import { PROBLEM, useSave } from "./use-save";

/** Where an idea on the board stands, saved when picked; and the rest it can do. */
export function IdeaStatusMenus({
  projectId,
  ideaId,
  status,
  viewUrl,
  children,
}: {
  projectId: string;
  ideaId: string;
  status: BoardIdeaStatus;
  /** Its public page, while the board is open. */
  viewUrl: string | null;
  /** Between the two menus. */
  children: ReactNode;
}) {
  const { save, pending, error } = useSave();
  const [now, setNow] = useState(status);
  const [saved, setSaved] = useState(false);
  const move = (to: BoardIdeaStatus) => {
    setNow(to);
    setSaved(false);
    save(setIdeaStatusAction, { projectId, ideaId, status: to }, (ok) => {
      if (!ok) setNow(status);
      setSaved(ok);
    });
  };
  return (
    <>
      {error ? (
        <p role="alert" className={PROBLEM}>
          {error}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {saved && !pending ? `Saved: ${STATUS_LABELS[now]}.` : ""}
      </p>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={pending}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <span aria-hidden className="size-2 rounded-full bg-tool" />
          <span className="sr-only">Status: </span>
          {STATUS_LABELS[now]}
          <ChevronDownIcon aria-hidden className="text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuRadioGroup
            value={now}
            onValueChange={(value) => {
              const to = BoardIdeaStatus.safeParse(value);
              if (to.success && to.data !== now) move(to.data);
            }}
          >
            {BOARD_IDEA_STATUSES.map((s) => (
              <DropdownMenuRadioItem key={s} value={s} closeOnClick>
                {STATUS_LABELS[s]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {children}
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="More"
          disabled={pending}
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
        >
          <EllipsisIcon aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {viewUrl ? (
            <DropdownMenuItem render={<a href={viewUrl} target="_blank" rel="noopener" />}>
              View on the board<span className="sr-only"> (opens in a new tab)</span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={() => save(setIdeaStatusAction, { projectId, ideaId, status: "declined" })}
          >
            Decline
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

"use client";

import type { BoardPage } from "@papertwig/core/board-page";
import { BoardTop } from "@papertwig/ui/board-page";
import { Button } from "@papertwig/ui/components/button";
import { type ComponentProps, type ReactNode, useState } from "react";
import { IdeaForm } from "./idea-form";

/**
 * The Ideas tab's top: the project's name with "Suggest an idea" beside it, the tabs, and the
 * form under them once asked for, so Turnstile's script loads only for someone about to write.
 */
export function SuggestIdea({
  blocks,
  title,
  tabs,
  ...form
}: { blocks: BoardPage | undefined; title: ReactNode; tabs: ReactNode } & Omit<
  ComponentProps<typeof IdeaForm>,
  "onSent" | "onCancel"
>) {
  const [state, setState] = useState<"closed" | "open" | "sent">("closed");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <BoardTop
        page={blocks}
        name={title}
        button={
          state === "open" ? null : (
            <Button className="h-11 px-5" onClick={() => setState("open")}>
              Suggest an idea
            </Button>
          )
        }
        tabs={tabs}
      />
      {state === "open" ? (
        <IdeaForm {...form} onSent={() => setState("sent")} onCancel={() => setState("closed")} />
      ) : null}
      {state === "sent" ? (
        <div role="status" className="rounded-sm border border-border bg-card px-5 py-4 text-sm">
          <p className="font-semibold">Thanks! Your idea is in.</p>
          <p className="text-muted-foreground">It shows here once it's been approved.</p>
        </div>
      ) : null}
    </div>
  );
}

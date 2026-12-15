"use client";

import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@papertwig/ui/components/dialog";
import { PlusIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { CreateProjectForm } from "./create-project-form";

// The last cell of the projects grid while the plan has room: opens "New project". Starts
// open when "New" › "Project" in the top bar sent ?new=1.
export function NewProject({ suffix, startOpen }: { suffix: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const close = useCallback(() => setOpen(false), []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            className="flex min-h-28 w-full @xl:min-h-52 flex-col items-center justify-center gap-2.5 rounded-2xl border border-border bg-sidebar text-sm font-semibold outline-none transition-colors hover:border-foreground/20 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          />
        }
      >
        <span className="flex size-9 items-center justify-center rounded-full border border-border bg-card">
          <PlusIcon aria-hidden className="size-4" />
        </span>
        New project
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-2.5 sm:max-w-[820px]">
        {open ? (
          <CreateProjectForm
            suffix={suffix}
            title={
              <DialogTitle className="font-display text-2xl leading-none font-extrabold tracking-[-0.03em]">
                New project
              </DialogTitle>
            }
            onCancel={close}
            onDone={close}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

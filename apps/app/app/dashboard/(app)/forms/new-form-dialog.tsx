"use client";

import type { FormTemplate } from "@papertwig/core/form-templates";
import { Dialog, DialogContent, DialogTrigger } from "@papertwig/ui/components/dialog";
import { useRef, useState } from "react";
import { CreateForm } from "./create-form";

// "New form" (Forms) or "New waitlist" (Overview), laid out like "New project"; the form goes in
// `project`, at `host`. Forms has no templates for now (owner, Phase 5b); the waitlist
// becomes the project's site later. `trigger` is the element that opens it.
export function NewFormDialog({
  project,
  host,
  taken,
  defaultOpen = false,
  template = "blank",
  trigger,
}: {
  project: { id: string; name: string };
  host: string;
  taken: readonly string[];
  defaultOpen?: boolean;
  template?: FormTemplate;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const nameRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent
        // Name first, every time: the default can pick the scrolling popup itself.
        initialFocus={nameRef}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl p-2.5 sm:max-w-[820px]"
      >
        {open ? (
          <CreateForm
            project={project}
            host={host}
            taken={taken}
            template={template}
            nameRef={nameRef}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

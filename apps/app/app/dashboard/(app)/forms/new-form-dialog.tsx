"use client";

import type { FormTemplate } from "@papertwig/core/form-templates";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { useState } from "react";
import { CreateForm } from "./create-form";

// "New form" (Forms) or "New waitlist" (Overview): a name in a dialog; the form goes in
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
  const what = template === "waitlist" ? "waitlist" : "form";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New {what}</DialogTitle>
          <DialogDescription>
            In {project.name}. It starts as a draft, so nothing is public until you publish.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <CreateForm project={project} host={host} taken={taken} template={template} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

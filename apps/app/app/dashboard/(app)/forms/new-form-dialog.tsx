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

// "New form": what to start from and a name, in a dialog; the form goes in `project`. On
// success the action opens the builder. `trigger` is the element that opens it (the header button or an
// empty-state card); `template` is the card picked when it opens.
export function NewFormDialog({
  project,
  defaultOpen = false,
  template = "blank",
  trigger,
}: {
  project: { id: string; name: string };
  defaultOpen?: boolean;
  template?: FormTemplate;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New form</DialogTitle>
          <DialogDescription>
            In {project.name}. It starts as a draft: nothing is public until you publish.
          </DialogDescription>
        </DialogHeader>
        {open ? <CreateForm project={project} template={template} /> : null}
      </DialogContent>
    </Dialog>
  );
}

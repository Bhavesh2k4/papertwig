"use client";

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

// "New form": name and project in a dialog; on success the action opens the builder.
// `trigger` is the element that opens it (the header button or the empty state's card).
export function NewFormDialog({
  projects,
  defaultOpen = false,
  trigger,
}: {
  projects: { id: string; name: string }[];
  defaultOpen?: boolean;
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
            Starts as a draft. Nothing is public until you publish.
          </DialogDescription>
        </DialogHeader>
        {open ? <CreateForm projects={projects} /> : null}
      </DialogContent>
    </Dialog>
  );
}

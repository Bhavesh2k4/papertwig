"use client";

import { Button } from "@papertwig/ui/components/button";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { PlusIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { CreateProjectForm } from "./create-project-form";

// Projects title, "New project" and the card it opens. The card starts open when the
// workspace has no project yet, or when "New" in the top bar sent ?new=1.
export function ProjectsHeader({
  note,
  suffix,
  planLine,
  startOpen,
}: {
  note: string;
  suffix: string;
  planLine: string;
  startOpen: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <PageHeader
        title="Projects"
        note={note}
        action={
          <Button onClick={() => setOpen((v) => !v)} aria-expanded={open}>
            <PlusIcon aria-hidden strokeWidth={2.2} />
            New project
          </Button>
        }
      />
      {open ? (
        <section
          aria-label="New project"
          className="rounded-xl border border-border bg-card px-6 py-5"
        >
          <CreateProjectForm suffix={suffix} onCancel={close} onDone={close} />
          <p className="mt-3.5 border-t border-divider pt-3.5 text-[0.8125rem] text-muted-foreground">
            {planLine}
          </p>
        </section>
      ) : null}
    </>
  );
}

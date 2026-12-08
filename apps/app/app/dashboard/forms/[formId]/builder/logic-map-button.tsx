"use client";

import type { FormDefinition } from "@papertwig/core";
import { jumpName, logicGraph } from "@papertwig/core/form-graph";
import { Button } from "@papertwig/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@papertwig/ui/components/dialog";
import { WorkflowIcon } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";

// The flowchart library (@xyflow/react) loads only when the map is opened.
const Flowchart = lazy(() => import("./flowchart"));

export function LogicMapButton({ draft }: { draft: FormDefinition }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <WorkflowIcon aria-hidden /> Logic map
      </DialogTrigger>
      <DialogContent
        data-tool="forms"
        className="h-[85vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-5xl"
      >
        <DialogHeader>
          <DialogTitle>Logic map</DialogTitle>
          <DialogDescription>
            Read only. Grey lines go to the next question; blue lines are jumps, listed below.
            Dashed red jumps go backwards and are ignored.
          </DialogDescription>
        </DialogHeader>
        {open ? <LogicMap draft={draft} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LogicMap({ draft }: { draft: FormDefinition }) {
  const graph = useMemo(() => logicGraph(draft), [draft]);
  const name = new Map(graph.nodes.map((n) => [n.id, n.label]));
  return (
    <>
      <div
        className="min-h-0 overflow-hidden rounded-xl border-2 border-foreground bg-card"
        aria-hidden
      >
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading map…</p>}>
          <Flowchart graph={graph} />
        </Suspense>
      </div>
      <details open className="max-h-40 overflow-auto text-sm">
        <summary className="cursor-pointer font-semibold">The map as a list</summary>
        <ul className="mt-2 grid gap-1" aria-label="Paths">
          {graph.edges.map((e) => (
            <li key={e.id}>
              {e.kind === "jump" ? `${jumpName(graph, e.id)}: ` : ""}
              {name.get(e.from)} → {name.get(e.to)}
              {e.label ? ` (${e.label})` : ""}
              {e.ignored ? ". Jumps only go forward." : ""}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

"use client";

import type { FormDefinition } from "@papertwig/core";
import { jumpName, logicGraph } from "@papertwig/core/form-graph";
import { lazy, Suspense, useMemo } from "react";

// The form's logic as a map (Logic tab). The flowchart library (@xyflow/react) loads only
// when the tab opens. The chart is a picture; the list under it says the same in words.
const Flowchart = lazy(() => import("./flowchart"));

export function LogicMap({ draft }: { draft: FormDefinition }) {
  const graph = useMemo(() => logicGraph(draft), [draft]);
  const name = new Map(graph.nodes.map((n) => [n.id, n.label]));
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Grey lines go to the next question; blue lines are jumps. Dashed red jumps go backwards and
        are ignored.
      </p>
      <div
        className="h-[min(60vh,32rem)] min-h-64 overflow-hidden rounded-xl border border-border bg-card"
        aria-hidden
      >
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Loading map…</p>}>
          <Flowchart graph={graph} />
        </Suspense>
      </div>
      <details open className="text-sm">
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

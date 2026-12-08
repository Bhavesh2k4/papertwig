"use client";

import "@xyflow/react/dist/style.css";
import { jumpName, type LogicGraph } from "@papertwig/core/form-graph";
import { cn } from "@papertwig/ui/lib/utils";
import {
  Background,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";

// The builder's read-only flowchart (Phase 3 slice 4), drawn from core's logicGraph.
// Questions and endings stand in one column; the next step runs down the middle and jumps
// leave and enter on the right. Nothing can be moved, joined or deleted here.

type Data = { label: string; kind: "question" | "ending" | "end"; conditional: boolean; n: string };
type MapNode = Node<Data, "step">;

const GAP = 110;
// Connection points are for editing; this map is read only.
const HIDDEN = { opacity: 0 };
// Jumps are numbered on the map; the list below it says each one's condition in full.

function Step({ data }: NodeProps<MapNode>) {
  return (
    <div
      className={cn(
        "w-60 rounded-xl border-2 bg-card px-3 py-2 text-left text-xs",
        data.kind === "question" ? "border-foreground" : "border-tool bg-tool-soft",
        data.conditional && "border-dashed",
      )}
    >
      <Handle type="target" position={Position.Top} id="in" isConnectable={false} style={HIDDEN} />
      <Handle
        type="target"
        position={Position.Right}
        id="jump-in"
        isConnectable={false}
        style={HIDDEN}
      />
      <p className="text-[11px] text-muted-foreground">
        {data.n}
        {data.conditional ? " · shown only sometimes" : ""}
      </p>
      <p className="line-clamp-2 font-semibold">{data.label}</p>
      <Handle
        type="source"
        position={Position.Bottom}
        id="out"
        isConnectable={false}
        style={HIDDEN}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="jump-out"
        isConnectable={false}
        style={HIDDEN}
      />
    </div>
  );
}

const nodeTypes = { step: Step };

export default function Flowchart({ graph }: { graph: LogicGraph }) {
  let q = 0;
  const nodes: MapNode[] = graph.nodes.map((n, i) => ({
    id: n.id,
    type: "step",
    position: { x: 0, y: i * GAP },
    data: {
      label: n.label,
      kind: n.kind,
      conditional: n.kind === "question" && n.conditional,
      n: n.kind === "question" ? `Question ${++q}` : n.kind === "ending" ? "Ending" : "End",
    },
  }));
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  let jumps = 0;
  const edges: Edge[] = graph.edges.map((e) => {
    const adjacent = (order.get(e.to) ?? 0) - (order.get(e.from) ?? 0) === 1;
    const straight = e.kind === "next" && adjacent;
    const color = e.ignored
      ? "var(--destructive)"
      : e.kind === "jump"
        ? "var(--tool)"
        : "var(--muted-foreground)";
    return {
      id: e.id,
      source: e.from,
      target: e.to,
      sourceHandle: straight ? "out" : "jump-out",
      targetHandle: straight ? "in" : "jump-in",
      type: straight ? "straight" : "smoothstep",
      ...(straight ? {} : { pathOptions: { offset: 140 + 24 * jumps++ } }),
      label: straight ? undefined : jumpName(graph, e.id),
      labelBgStyle: { fill: "var(--card)" },
      style: { stroke: color, strokeWidth: 2, ...(e.ignored ? { strokeDasharray: "6 4" } : {}) },
      markerEnd: { type: MarkerType.ArrowClosed, color },
      labelStyle: { fontSize: 11 },
    };
  });
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      fitView
      fitViewOptions={{ padding: 0.15 }}
      minZoom={0.2}
      proOptions={{ hideAttribution: false }}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

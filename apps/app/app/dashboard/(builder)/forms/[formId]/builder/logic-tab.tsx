"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { logicGraph } from "@papertwig/core/form-graph";
import { cn } from "@papertwig/ui/lib/utils";
import { useMemo, useState } from "react";
import type { Edit } from "./builder";
import { SelectField } from "./controls";
import { LogicEditor } from "./logic-editor";
import { LogicList } from "./logic-list";
import { LogicMap } from "./logic-map";
import { LogicNav } from "./logic-nav";
import { Warn } from "./rule-card";

// The Logic tab (owner's Logic mockups): questions on the left, the whole form's paths in
// the middle as a map or a table, and on the map the picked question's rules on the right.
// Below 1280px the list on the left becomes a menu and the panel goes under the map.

type View = "map" | "list";

export function LogicTab({
  draft,
  edit,
  selected,
  onSelect,
  problems,
  onSettings,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: string | null;
  onSelect: (id: string) => void;
  problems: FormProblem[];
  /** Opens Form settings, where variables are added. */
  onSettings: () => void;
}) {
  const [view, setView] = useState<View>("map");
  const [withLogic, setWithLogic] = useState(false);
  const graph = useMemo(() => logicGraph(draft), [draft]);
  const index = Math.max(
    0,
    draft.questions.findIndex((q) => q.id === selected),
  );
  const question = draft.questions[index];

  if (!question) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Add questions in Build first; logic decides which of them each visitor sees.
      </p>
    );
  }

  const backwards = graph.edges.filter((e) => e.ignored);
  const firstBack = draft.questions.find((q) => `q:${q.id}` === backwards[0]?.from);
  const header = (
    <>
      <ViewSwitch view={view} onView={setView} />
      {backwards.length && firstBack ? (
        <button
          type="button"
          onClick={() => {
            setView("map");
            onSelect(firstBack.id);
          }}
          className="ml-1 inline-flex items-center gap-1.5 rounded text-xs font-semibold text-destructive outline-none hover:underline hover:underline-offset-3 focus-visible:ring-2 focus-visible:ring-ring sm:ml-3"
        >
          <Warn>!</Warn>
          {backwards.length === 1
            ? "1 rule jumps backwards"
            : `${backwards.length} rules jump backwards`}
        </button>
      ) : null}
    </>
  );
  const map = view === "map";

  return (
    <div
      className={cn(
        "grid gap-3 p-4 xl:h-full xl:gap-0 xl:p-0",
        map ? "xl:grid-cols-[264px_minmax(0,1fr)_380px]" : "xl:grid-cols-[264px_minmax(0,1fr)]",
      )}
    >
      <aside
        aria-label="Questions and endings"
        className="hidden min-h-0 flex-col border-r border-border bg-sidebar xl:flex"
      >
        <LogicNav
          draft={draft}
          selected={question.id}
          onSelect={onSelect}
          problems={problems}
          withLogic={withLogic}
          onWithLogic={setWithLogic}
        />
      </aside>
      <div className="xl:hidden">
        <SelectField label="Question" value={question.id} onChange={onSelect} hideLabel>
          {draft.questions.map((q, i) => (
            <option key={q.id} value={q.id}>
              {i + 1} · {q.label || "Untitled"}
              {q.rules?.length
                ? ` (${q.rules.length} ${q.rules.length === 1 ? "rule" : "rules"})`
                : ""}
            </option>
          ))}
        </SelectField>
      </div>
      <section
        aria-label={map ? "Logic map" : "Logic list"}
        className={cn(
          "min-h-0 min-w-0 overflow-hidden max-xl:rounded-xl max-xl:border max-xl:border-border",
          map ? "bg-canvas max-xl:h-[60vh] max-xl:min-h-80" : "bg-background max-xl:border-0",
        )}
      >
        {map ? (
          <LogicMap draft={draft} selected={question.id} onSelect={onSelect} header={header} />
        ) : (
          <LogicList
            draft={draft}
            edit={edit}
            selected={question.id}
            header={header}
            onEdit={(id) => {
              setView("map");
              onSelect(id);
            }}
          />
        )}
      </section>
      {map ? (
        <section
          aria-label={`Logic for question ${index + 1}`}
          className="min-h-0 bg-background max-xl:rounded-xl max-xl:border max-xl:border-border xl:overflow-y-auto xl:border-l xl:border-border"
        >
          <LogicEditor
            key={question.id}
            draft={draft}
            edit={edit}
            question={question}
            index={index}
            onSettings={onSettings}
          />
        </section>
      ) : null}
    </div>
  );
}

/** Map | List, as two pressed-state buttons in a box (owner's mockups). */
function ViewSwitch({ view, onView }: { view: View; onView: (v: View) => void }) {
  const option = (v: View, text: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => onView(v)}
      className="h-[26px] rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:font-semibold aria-pressed:text-foreground pointer-coarse:h-9"
    >
      {text}
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: two pressed-state buttons read better here than a fieldset of radios, and keep the mockup's look
    <div
      role="group"
      aria-label="View"
      className="inline-flex shrink-0 gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
    >
      {option("map", "Map")}
      {option("list", "List")}
    </div>
  );
}

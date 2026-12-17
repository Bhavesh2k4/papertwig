"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { withPlan } from "@papertwig/core/form-access";
import type { PlanKey } from "@papertwig/core/plans";
import { useSyncExternalStore } from "react";
import type { Edit, Selection } from "./builder";
import { EndingList } from "./ending-list";
import { TabletBuild } from "./narrow-build";
import { PhoneBuild } from "./phone-build";
import { Preview } from "./preview";
import { type Place, Problems } from "./problems";
import { QuestionList } from "./question-list";
import { type PanelLayout, SidePanel } from "./side-panel";

type Props = {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  onPlace: (p: Place) => void;
  onLogic: () => void;
  problems: FormProblem[];
  plan: PlanKey;
  url: string;
};

type Size = "wide" | "tablet" | "phone";
const WIDE = "(min-width: 1280px)";
const TABLET = "(min-width: 768px)";
const subscribe = (fn: () => void) => {
  const queries = [window.matchMedia(WIDE), window.matchMedia(TABLET)];
  for (const m of queries) m.addEventListener("change", fn);
  return () => {
    for (const m of queries) m.removeEventListener("change", fn);
  };
};
/** Three columns from 1280px, tablet from 768px, else phone. The server renders wide. */
function useSize(): Size {
  return useSyncExternalStore(
    subscribe,
    () =>
      window.matchMedia(WIDE).matches
        ? "wide"
        : window.matchMedia(TABLET).matches
          ? "tablet"
          : "phone",
    () => "wide",
  );
}

// The Build tab (owner's builder mockups). From 1280px: questions and endings (264px), the
// live preview, and the Question | Design panel (340px), each scrolling on its own.
// Tablets and phones: see narrow-build.tsx.
export function BuildTab(props: Props) {
  const size = useSize();
  const { draft, edit, selected, onSelect, problems } = props;
  const panel = (layout: PanelLayout, onDone?: () => void) => (
    <SidePanel
      draft={draft}
      edit={edit}
      selected={selected}
      onSelect={onSelect}
      plan={props.plan}
      onLogic={props.onLogic}
      layout={layout}
      onDone={onDone}
    />
  );
  const preview = (
    <Preview
      // As the live page shows it on this plan (a feature it lost after a downgrade, a
      // badge it may not hide), while edits still go to the draft.
      draft={withPlan(draft, props.plan)}
      edit={edit}
      selected={selected}
      onSelect={onSelect}
      url={props.url}
      bare={size !== "wide"}
    />
  );

  if (size !== "wide") {
    const Narrow = size === "tablet" ? TabletBuild : PhoneBuild;
    return (
      <Narrow
        draft={draft}
        edit={edit}
        selected={selected}
        onSelect={onSelect}
        onPlace={props.onPlace}
        problems={problems}
        preview={preview}
        panel={panel}
      />
    );
  }
  return (
    <div className="grid h-full grid-cols-[264px_minmax(0,1fr)_340px]">
      <section
        aria-label="Questions"
        className="flex min-h-0 flex-col overflow-y-auto border-r border-border bg-sidebar"
      >
        <QuestionList
          draft={draft}
          edit={edit}
          selected={selected}
          onSelect={onSelect}
          problems={problems}
        />
        <EndingList draft={draft} edit={edit} selected={selected} onSelect={onSelect} />
        <div className="mt-auto px-2 pb-3">
          <Problems draft={draft} problems={problems} onSelect={props.onPlace} />
        </div>
      </section>
      <section aria-label="Preview" className="min-h-0 bg-canvas">
        {preview}
      </section>
      <section
        aria-label="Settings"
        className="min-h-0 overflow-y-auto border-l border-border bg-background"
      >
        {panel("column")}
      </section>
    </div>
  );
}

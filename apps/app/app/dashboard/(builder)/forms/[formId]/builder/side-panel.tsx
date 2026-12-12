"use client";

import type { FormDefinition } from "@papertwig/core";
import type { PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { PaletteIcon } from "lucide-react";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { EndingSettings } from "./ending-settings";
import { ItemActions } from "./item-actions";
import { SoonBadge } from "./plan-badge";
import { QuestionSettings } from "./question-settings";

/** column: the right column from 1280px. tablet: under the preview, in two columns. phone: the editing sheet. */
export type PanelLayout = "column" | "tablet" | "phone";

// The Build tab's settings panel (builder refresh): "Question | Design", or "Ending |
// Design" when an ending is selected. From 1280px a header with Duplicate and Delete sits
// under the switch; on tablets and phones they share its row ("Question 3 | Design"), and
// phones add Done. Design (themes) arrives in Phase 5; its tab says so.
export function SidePanel({
  draft,
  edit,
  selected,
  onSelect,
  plan,
  onLogic,
  layout = "column",
  onDone,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  plan: PlanKey;
  onLogic: () => void;
  layout?: PanelLayout;
  /** Phones: closes the panel. */
  onDone?: () => void;
}) {
  const [view, setView] = useState<"item" | "design">("item");
  const question =
    selected?.kind === "question" ? draft.questions.find((q) => q.id === selected.id) : undefined;
  const ending =
    selected?.kind === "ending" ? draft.endings?.find((e) => e.id === selected.id) : undefined;
  const number = question
    ? draft.questions.indexOf(question) + 1
    : ending
      ? (draft.endings ?? []).indexOf(ending) + 1
      : 0;
  const first = ending ? "Ending" : "Question";
  const name = number ? `${first} ${number}` : first;
  const wide = layout === "column";
  const actions = (
    <ItemActions
      draft={draft}
      selected={selected}
      edit={edit}
      onSelect={onSelect}
      className={layout === "phone" ? "size-10" : undefined}
    />
  );

  const tabs = (
    <div
      role="tablist"
      aria-label="Panel"
      className={cn(
        "gap-0.5 rounded-[9px] border border-border bg-card p-[3px]",
        wide ? "mx-3 mt-3 grid grid-cols-2" : "inline-flex",
      )}
    >
      {(
        [
          ["item", wide ? first : name],
          ["design", "Design"],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => setView(v)}
          className={cn(
            "rounded-md font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
            wide ? "h-[30px] text-[0.8125rem]" : "h-[26px] px-2.5 text-xs",
            view === v && "bg-muted font-semibold text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );

  const body =
    view === "design" ? (
      <div className="grid justify-items-start gap-2 p-4">
        <span className="grid size-8 place-items-center rounded-lg bg-muted">
          <PaletteIcon aria-hidden className="size-4" />
        </span>
        <div className="flex items-center gap-2">
          <h3 className="text-[0.8125rem] font-semibold">Themes</h3>
          <SoonBadge />
        </div>
        <p className="text-[0.8125rem] text-muted-foreground">
          Colours, fonts, a background and your logo arrive in Phase 5. Until then every form uses
          the look shown in the preview.
        </p>
      </div>
    ) : question ? (
      <QuestionSettings
        key={question.id}
        draft={draft}
        question={question}
        edit={edit}
        onLogic={onLogic}
        columns={layout === "tablet"}
      />
    ) : ending ? (
      <EndingSettings
        key={ending.id}
        draft={draft}
        ending={ending}
        edit={edit}
        plan={plan}
        columns={layout === "tablet"}
      />
    ) : (
      <p className="p-4 text-[0.8125rem] text-muted-foreground">
        Pick a question or an ending to edit it, or add one from the list.
      </p>
    );

  if (wide)
    return (
      <div className="grid content-start">
        {tabs}
        {view === "item" && number ? (
          <div className="mt-1.5 flex h-11 items-center pr-2 pl-4">
            <h2 className="text-[0.8125rem] font-semibold">{name}</h2>
            {actions}
          </div>
        ) : null}
        <div role="tabpanel" aria-label={view === "design" ? "Design" : first}>
          {body}
        </div>
      </div>
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <h2 className="sr-only">{number ? name : "Settings"}</h2>
      <div
        className={cn(
          "flex shrink-0 items-center border-b border-border",
          layout === "phone" ? "gap-1 pt-1.5 pr-2 pb-2 pl-4" : "gap-2 pt-1.5 pr-3 pb-2.5 pl-5",
        )}
      >
        {tabs}
        {view === "item" ? actions : null}
        {onDone ? (
          <Button
            size="sm"
            className={cn("h-9", view === "item" && number ? "ml-1" : "ml-auto")}
            onClick={onDone}
          >
            Done
          </Button>
        ) : null}
      </div>
      <div
        role="tabpanel"
        aria-label={view === "design" ? "Design" : first}
        className={cn("min-h-0 flex-1 overflow-y-auto", layout === "phone" && "pt-2.5 pb-6")}
      >
        {body}
      </div>
    </div>
  );
}

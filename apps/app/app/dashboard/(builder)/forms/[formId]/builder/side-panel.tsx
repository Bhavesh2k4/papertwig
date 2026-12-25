"use client";

import type { FormDefinition } from "@papertwig/core";
import { setWelcome } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type { FormKind } from "@papertwig/core/form-templates";
import type { PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { Group, TextField } from "./controls";
import { DesignSettings } from "./design-settings";
import { EndingSettings } from "./ending-settings";
import { ItemActions } from "./item-actions";
import { QuestionSettings } from "./question-settings";

/** column: the right column from 1280px. tablet: under the preview, in two columns. phone: the editing sheet. */
export type PanelLayout = "column" | "tablet" | "phone";

// The Build tab's settings panel (builder refresh): "Question | Design", or "Ending |
// Design" when an ending is selected. On tablets and phones Duplicate and Delete share the
// switch's row ("Question 3 | Design"), and phones add Done. Design holds the form's theme and
// font (Phase 5 slice 6).
export function SidePanel({
  draft,
  edit,
  selected,
  onSelect,
  plan,
  kind,
  onLogic,
  layout = "column",
  onDone,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  plan: PlanKey;
  kind: FormKind;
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
  const welcome = selected?.kind === "welcome" ? draft.welcome : undefined;
  const number = question
    ? draft.questions.indexOf(question) + 1
    : ending
      ? (draft.endings ?? []).indexOf(ending) + 1
      : 0;
  const first = welcome ? "Welcome" : ending ? "Ending" : "Question";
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

  const views = [
    ["item", wide ? first : name],
    ["design", "Design"],
  ] as const;
  // From 1280px, two tabs cut into the panel's top edge: the open one is the panel's white.
  const cutTabs = (
    <div
      role="tablist"
      aria-label="Panel"
      className="sticky top-0 z-10 grid h-11 grid-cols-2 bg-sidebar"
    >
      {views.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => setView(v)}
          className="border-b border-border text-sm text-muted-foreground outline-none not-first:border-l hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring aria-selected:border-b-card aria-selected:bg-card aria-selected:font-semibold aria-selected:text-foreground"
        >
          {label}
        </button>
      ))}
    </div>
  );
  const tabs = (
    <div
      role="tablist"
      aria-label="Panel"
      className="inline-flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
    >
      {views.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => setView(v)}
          className={cn(
            "h-[26px] rounded-md px-2.5 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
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
      <DesignSettings draft={draft} edit={edit} plan={plan} />
    ) : question ? (
      <QuestionSettings
        key={question.id}
        draft={draft}
        question={question}
        edit={edit}
        plan={plan}
        kind={kind}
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
    ) : welcome ? (
      <Group>
        <TextField
          inline
          label="Button label"
          value={welcome.button ?? ""}
          maxLength={L.buttonChars}
          placeholder="Start"
          onChange={(v) =>
            edit((d) =>
              d.welcome ? setWelcome(d, { ...d.welcome, button: v.trim() ? v : undefined }) : d,
            )
          }
        />
      </Group>
    ) : (
      <p className="p-4 text-[0.8125rem] text-muted-foreground">
        Pick a question or an ending to edit it, or add one from the list.
      </p>
    );

  if (wide)
    return (
      <div className="grid content-start">
        {cutTabs}
        <div role="tabpanel" aria-label={view === "design" ? "Design" : first} className="pt-3">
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
        className={cn(
          "relative min-h-0 flex-1 overflow-y-auto",
          layout === "phone" && "pt-2.5 pb-6",
        )}
      >
        {body}
      </div>
    </div>
  );
}

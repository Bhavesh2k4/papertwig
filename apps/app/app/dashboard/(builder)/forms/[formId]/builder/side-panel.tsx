"use client";

import type { FormDefinition } from "@papertwig/core";
import type { PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { PaletteIcon } from "lucide-react";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { EndingSettings } from "./ending-settings";
import { SoonBadge } from "./plan-badge";
import { QuestionSettings } from "./question-settings";

// The Build tab's right panel (builder refresh): "Question | Design", or "Ending | Design"
// when an ending is selected. Design (themes) arrives in Phase 5; its tab says so.
export function SidePanel({
  draft,
  edit,
  selected,
  plan,
  onLogic,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  plan: PlanKey;
  onLogic: () => void;
}) {
  const [view, setView] = useState<"item" | "design">("item");
  const question =
    selected?.kind === "question" ? draft.questions.find((q) => q.id === selected.id) : undefined;
  const ending =
    selected?.kind === "ending" ? draft.endings?.find((e) => e.id === selected.id) : undefined;
  const first = ending ? "Ending" : "Question";

  return (
    <div className="grid content-start gap-4">
      <div
        role="tablist"
        aria-label="Panel"
        className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5"
      >
        {(
          [
            ["item", first],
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
              "rounded-md px-3 py-1.5 text-[0.8125rem] font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring",
              view === v && "bg-card font-semibold text-foreground shadow-xs",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label={view === "design" ? "Design" : first}>
        {view === "design" ? (
          <div className="grid justify-items-start gap-3 rounded-xl border border-border bg-card p-4">
            <span className="grid size-9 place-items-center rounded-lg bg-tool-soft text-tool-ink">
              <PaletteIcon aria-hidden className="size-4" />
            </span>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Themes</h2>
              <SoonBadge />
            </div>
            <p className="text-sm text-muted-foreground">
              Colours, fonts, a background and your logo arrive in Phase 5. Until then every form
              uses the Magpie Forms look shown in the preview.
            </p>
          </div>
        ) : question ? (
          <QuestionSettings
            key={question.id}
            draft={draft}
            question={question}
            edit={edit}
            onLogic={onLogic}
          />
        ) : ending ? (
          <EndingSettings key={ending.id} draft={draft} ending={ending} edit={edit} plan={plan} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Pick a question or an ending to edit it, or add one from the list.
          </p>
        )}
      </div>
    </div>
  );
}

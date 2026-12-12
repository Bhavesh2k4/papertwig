"use client";

import type { FormDefinition } from "@papertwig/core";
import { TYPE_NAMES } from "@papertwig/core/form-edit";
import { cn } from "@papertwig/ui/lib/utils";
import { GitBranchIcon } from "lucide-react";
import type { Edit } from "./builder";
import { LogicEditor } from "./logic-editor";
import { LogicMap } from "./logic-map";
import { questionUpdate } from "./question-settings";
import { TYPE_ICONS } from "./type-icons";

// The Logic tab (builder refresh): pick a question, see the whole form's paths as a map,
// and edit the picked question's show-if and rules.
export function LogicTab({
  draft,
  edit,
  selected,
  onSelect,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const index = draft.questions.findIndex((q) => q.id === selected);
  const question = draft.questions[index] ?? draft.questions[0];
  const at = question ? draft.questions.indexOf(question) : -1;

  if (!question) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Add questions in Build first; logic decides which of them each visitor sees.
      </p>
    );
  }
  return (
    <div className="grid gap-4 p-4 xl:h-full xl:grid-cols-[264px_minmax(0,1fr)_380px] xl:gap-0 xl:p-0">
      <nav
        aria-label="Questions"
        className="grid content-start gap-0.5 xl:overflow-y-auto xl:border-r xl:border-border xl:p-3"
      >
        {draft.questions.map((q, i) => {
          const Icon = TYPE_ICONS[q.type];
          const here = q === question;
          const logic = q.showIf !== undefined || (q.rules?.length ?? 0) > 0;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onSelect(q.id)}
              aria-current={here ? "true" : undefined}
              aria-label={`Question ${i + 1}, ${TYPE_NAMES[q.type]}: ${q.label}${logic ? ", has logic" : ""}`}
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring",
                here && "bg-tool-soft hover:bg-tool-soft",
              )}
            >
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {i + 1}
              </span>
              <Icon aria-hidden className="size-3.5 shrink-0 text-tool-ink" />
              <span className="truncate font-medium">{q.label || "Untitled"}</span>
              {logic ? (
                <GitBranchIcon
                  aria-hidden
                  className="ml-auto size-3.5 shrink-0 text-muted-foreground"
                />
              ) : null}
            </button>
          );
        })}
      </nav>
      <section
        aria-label="Logic map"
        className="grid content-start gap-3 xl:overflow-y-auto xl:p-6"
      >
        <LogicMap draft={draft} />
      </section>
      <section
        aria-label={`Logic for question ${at + 1}`}
        className="grid content-start gap-4 xl:overflow-y-auto xl:border-l xl:border-border xl:bg-card xl:p-4"
      >
        <h2 className="text-sm font-semibold">
          Question {at + 1}: {question.label}
        </h2>
        <LogicEditor
          key={question.id}
          draft={draft}
          question={question}
          index={at}
          update={questionUpdate(edit, question.id)}
        />
      </section>
    </div>
  );
}

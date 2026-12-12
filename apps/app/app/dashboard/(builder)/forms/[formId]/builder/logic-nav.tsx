"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { TYPE_NAMES } from "@papertwig/core/form-edit";
import { Label } from "@papertwig/ui/components/label";
import { Switch } from "@papertwig/ui/components/switch";
import { cn } from "@papertwig/ui/lib/utils";
import { EyeOffIcon, GitBranchIcon } from "lucide-react";
import { useId } from "react";
import { Tile } from "./narrow-build";
import { problemsFor } from "./problems";

// The Logic tab's list of questions (owner's Logic mockups): number, type, title, a red "!"
// when the question has a problem and a blue badge with its number of rules. "With logic"
// keeps only questions that have rules or are shown only when conditions are met.

export const hasLogic = (q: FormDefinition["questions"][number]) =>
  q.showIf !== undefined || (q.rules?.length ?? 0) > 0;

export function LogicNav({
  draft,
  selected,
  onSelect,
  problems,
  withLogic,
  onWithLogic,
}: {
  draft: FormDefinition;
  selected: string;
  onSelect: (id: string) => void;
  problems: FormProblem[];
  withLogic: boolean;
  onWithLogic: (on: boolean) => void;
}) {
  const id = useId();
  const shown = draft.questions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => !withLogic || hasLogic(q));
  const endings = draft.endings ?? [];
  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-2 pr-3 pl-4">
        <h2 className="text-[0.8125rem] font-semibold">Questions</h2>
        <span className="ml-auto inline-flex items-center gap-1.5">
          <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
            With logic
          </Label>
          <Switch id={id} size="xs" checked={withLogic} onCheckedChange={(on) => onWithLogic(on)} />
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <nav aria-label="Questions" className="flex flex-col gap-px">
          {shown.map(({ q, i }) => {
            const here = q.id === selected;
            const count = q.rules?.length ?? 0;
            const broken = problemsFor(problems, i).length > 0;
            return (
              <button
                key={q.id}
                type="button"
                onClick={() => onSelect(q.id)}
                aria-current={here ? "true" : undefined}
                aria-label={`Question ${i + 1}, ${TYPE_NAMES[q.type]}: ${q.label}${hasLogic(q) ? ", has logic" : ""}${broken ? ", has a problem" : ""}`}
                className={cn(
                  "flex h-10 items-center gap-2.5 rounded-lg pr-2 pl-2.5 text-left text-[0.8125rem] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring max-md:h-11",
                  here && "bg-card font-semibold shadow-[0_0_0_1px_var(--border)] hover:bg-card",
                )}
              >
                <span className="w-4 shrink-0 text-right text-xs font-normal text-subtle-foreground tabular-nums">
                  {i + 1}
                </span>
                <Tile item={{ kind: "question", q }} size="sm" />
                <span className="min-w-0 flex-1 truncate">{q.label || "Untitled"}</span>
                {broken ? (
                  <span className="inline-flex h-5 shrink-0 items-center rounded-[5px] bg-destructive/10 px-1.5 text-[0.6875rem] font-bold text-destructive">
                    !
                  </span>
                ) : null}
                {q.showIf ? (
                  <EyeOffIcon aria-hidden className="size-3.5 shrink-0 text-subtle-foreground" />
                ) : null}
                {count ? (
                  <span
                    data-tool="forms"
                    className="inline-flex h-5 shrink-0 items-center gap-1 rounded-[5px] bg-tool-soft px-1.5 text-[0.6875rem] font-bold text-tool-ink"
                  >
                    <GitBranchIcon aria-hidden className="size-3" strokeWidth={2.25} />
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
          {shown.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              No question has logic yet. Pick one with the switch off to add a rule.
            </p>
          ) : null}
        </nav>
        {endings.length ? (
          <>
            <h2 className="mt-3.5 border-t border-border px-2 pt-3 pb-1 text-[0.8125rem] font-semibold">
              Endings
            </h2>
            <ul className="flex flex-col gap-px">
              {endings.map((e) => (
                <li
                  key={e.id}
                  className="flex h-10 items-center gap-2.5 pr-2 pl-2.5 text-[0.8125rem]"
                >
                  <span aria-hidden className="w-4 shrink-0" />
                  <Tile item={{ kind: "ending", e }} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{e.title || "Untitled"}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </>
  );
}

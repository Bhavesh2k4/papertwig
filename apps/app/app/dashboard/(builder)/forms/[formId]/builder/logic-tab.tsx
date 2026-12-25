"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { tidy } from "@papertwig/core/form-logic-view";
import { reach } from "@papertwig/core/form-reach";
import { useMemo, useRef } from "react";
import type { Edit } from "./builder";
import { LogicMap } from "./logic-map";
import { LogicPanel } from "./logic-panel";
import { isUnfinishedRule } from "./logic-rules";
import { VariablesBox } from "./logic-variables";

// The Logic tab (owner's pick, 2026-12-25): the whole form as a map, and beside it what
// happens after the picked question. Below 1024px the rules go under the map.

export function LogicTab({
  draft: saved,
  edit,
  selected,
  onSelect,
  problems,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: string | null;
  onSelect: (id: string) => void;
  problems: FormProblem[];
}) {
  // Rules in the order this tab writes them, so a place in the list means the same everywhere.
  const draft = useMemo(() => ({ ...saved, questions: saved.questions.map(tidy) }), [saved]);
  const seen = useMemo(() => reach(draft), [draft]);
  const panel = useRef<HTMLElement>(null);
  const index = Math.max(
    0,
    draft.questions.findIndex((q) => q.id === selected),
  );
  const question = draft.questions[index];

  if (!question) {
    return (
      <p className="p-6 text-sm text-muted-foreground">
        Add questions in Build first. Then choose here where each answer leads.
      </p>
    );
  }

  const broken = new Set(
    draft.questions
      .filter(
        (q, i) =>
          q.rules?.some(isUnfinishedRule) ||
          problems.some(
            ({ path }) =>
              path[0] === "questions" &&
              path[1] === i &&
              (path[2] === "rules" || path[2] === "showIf"),
          ),
      )
      .map((q) => q.id),
  );

  return (
    <div
      data-tool="forms"
      className="grid lg:h-full lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[minmax(0,1fr)]"
    >
      <section
        aria-label="Logic map"
        className="min-w-0 bg-canvas max-lg:h-[55dvh] max-lg:border-b max-lg:border-border"
      >
        <LogicMap
          draft={draft}
          reach={seen}
          selected={question.id}
          broken={broken}
          onSelect={(id) => {
            onSelect(id);
            // On a phone the rules are under the map: bring them up.
            if (window.innerWidth < 1024) panel.current?.scrollIntoView({ behavior: "smooth" });
          }}
        />
      </section>
      <section
        ref={panel}
        aria-label={`Logic for question ${index + 1}`}
        className="relative grid min-w-0 auto-rows-max content-start gap-4 border-border bg-background p-4 lg:overflow-y-auto lg:border-l"
      >
        <LogicPanel
          key={question.id}
          draft={draft}
          edit={edit}
          index={index}
          question={question}
          reach={seen}
          problems={problems}
          moved={saved.questions[index]?.rules !== undefined && !same(saved, draft, index)}
        />
        <VariablesBox draft={draft} edit={edit} />
      </section>
    </div>
  );
}

const same = (a: FormDefinition, b: FormDefinition, i: number) =>
  JSON.stringify(a.questions[i]?.rules) === JSON.stringify(b.questions[i]?.rules);

"use client";

import type { FormDefinition, FormProblem, Question } from "@papertwig/core";
import { questionName, replaceQuestion } from "@papertwig/core/form-edit";
import { type Logic, readLogic, writeLogic } from "@papertwig/core/form-logic-view";
import type { Reach } from "@papertwig/core/form-reach";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import type { Edit } from "./builder";
import { Conditions } from "./logic-conditions";
import { After, isUnfinishedRule, neverWhy } from "./logic-rules";
import { Points, Sums } from "./logic-sums";

// Everything one question does: where people go after it, and what its answers do to the
// form's variables. Every change is written to the draft at once, unfinished rules too: those
// are flagged, and stop a publish.

const alert = "text-[0.8125rem] text-destructive";

export function LogicPanel({
  draft,
  edit,
  index,
  question: q,
  reach,
  problems,
  moved,
}: {
  draft: FormDefinition;
  edit: Edit;
  index: number;
  question: Question;
  reach: Reach;
  problems: FormProblem[];
  /** The saved rules are in another order, so a problem's rule number says nothing here. */
  moved: boolean;
}) {
  const [full, setFull] = useState(false);
  const logic = readLogic(q);
  const rules = q.rules ?? [];
  const firstGo = rules.length - logic.gos.length - (logic.other ? 1 : 0);
  const change = (fn: (l: Logic) => Partial<Logic>) => {
    const next = (from: Question) => {
      const now = readLogic(from);
      return writeLogic(from, { ...now, ...fn(now) });
    };
    // More than a question may have would not save.
    const after = next(q).rules ?? [];
    const over =
      after.length > Math.max(L.rulesPerQuestion, rules.length) ||
      after.some((r) => (r.set?.length ?? 0) > L.calculationsPerRule);
    setFull(over);
    if (over) return;
    edit((d) => {
      const from = d.questions.find((x) => x.id === q.id);
      return from ? replaceQuestion(d, next(from)) : d;
    });
  };

  const mine = problems.filter(({ path }) => path[0] === "questions" && path[1] === index);
  const about = (r: number) => {
    const rule = rules[r];
    if (moved || !rule || isUnfinishedRule(rule)) return [];
    return unique(mine.filter(({ path }) => path[2] === "rules" && path[3] === r));
  };
  const general = unique(
    mine.filter(({ path }) => path[2] === "showIf" || (moved && path[2] === "rules")),
  );

  return (
    <section aria-label="Rules" className="overflow-hidden rounded-sm border border-border bg-card">
      <h2 className="border-b border-border bg-background px-4 py-3 text-base font-semibold break-words">
        {index + 1}. {questionName(q)}
      </h2>
      {reach.seen.has(q.id) ? null : (
        <p role="status" className={cn(alert, "border-b border-border px-4 py-3")}>
          Nobody gets here. The rules before it always go past it.
        </p>
      )}
      {general.length || full ? (
        <div role="alert" className={cn(alert, "grid gap-1 border-b border-border px-4 py-3")}>
          {general.map((m) => (
            <p key={m}>{m}</p>
          ))}
          {full ? <p>That's the most rules one question can have.</p> : null}
        </div>
      ) : null}
      {q.showIf ? (
        <div className="grid gap-2.5 border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Only asked if</h3>
            <button
              type="button"
              className="min-h-8 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
              onClick={() =>
                edit((d) => ({
                  ...d,
                  questions: d.questions.map((x) => {
                    if (x.id !== q.id) return x;
                    const { showIf: _old, ...rest } = x;
                    return rest as Question;
                  }),
                }))
              }
            >
              Ask everyone
            </button>
          </div>
          <Conditions
            draft={draft}
            index={index}
            group={q.showIf}
            name="Only asked if"
            own={false}
            onChange={(showIf) =>
              edit((d) => ({
                ...d,
                questions: d.questions.map((x) => (x.id === q.id ? { ...x, showIf } : x)),
              }))
            }
          />
        </div>
      ) : null}
      <After
        draft={draft}
        index={index}
        q={q}
        logic={logic}
        change={change}
        about={(n) => about(firstGo + n)}
        never={(n) => neverWhy(reach, q, firstGo + n)}
        elseUsed={
          !reach.seen.has(q.id) ||
          reach.used.has(`${q.id}:${logic.other ? rules.length - 1 : "else"}`)
        }
      />
      <Points draft={draft} edit={edit} q={q} logic={logic} change={change} />
      <Sums
        draft={draft}
        edit={edit}
        index={index}
        q={q}
        logic={logic}
        change={change}
        about={(n) => about(firstGo - logic.sums.length + n)}
        never={(n) => neverWhy(reach, q, firstGo - logic.sums.length + n)}
      />
    </section>
  );
}

const unique = (list: FormProblem[]) => [...new Set(list.map((p) => p.message))];

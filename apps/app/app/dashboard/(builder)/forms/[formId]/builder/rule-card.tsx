"use client";

import type { Calc, FormDefinition, Rule, Target } from "@papertwig/core";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import type * as React from "react";
import { CalcRow } from "./calc-row";
import { ConditionRows, type Source } from "./condition-editor";
import { AddLink, CompactSelect, Keyword } from "./logic-controls";
import { RowMenu } from "./row-menu";

// A rule as a card (owner's Logic mockups): "Rule 1 …", "Go to [5 · Anything else…]",
// "when [is] [A friend told me]", "and | or", more conditions, "+ Condition", then under a
// dashed rule "Also [Add] [10] [to score]". The ⋯ menu moves, copies and deletes it.

export const targetKey = (t: Target | undefined) =>
  !t ? "" : "ending" in t ? `e:${t.ending}` : `q:${t.question}`;

export const targetOf = (k: string): Target | null =>
  k === "" ? null : k.startsWith("e:") ? { ending: k.slice(2) } : { question: k.slice(2) };

/** Later questions and the endings, plus the current target when it is not allowed. */
export function TargetOptions({
  draft,
  index,
  current,
}: {
  draft: FormDefinition;
  index: number;
  current: string;
}) {
  const later = draft.questions.slice(index + 1);
  const endings = draft.endings ?? [];
  const known =
    current === "" ||
    later.some((q) => current === `q:${q.id}`) ||
    endings.some((e) => current === `e:${e.id}`);
  const at = draft.questions.findIndex((q) => current === `q:${q.id}`);
  const back = draft.questions[at];
  return (
    <>
      {known ? null : (
        <option value={current}>
          {back
            ? `${at + 1} · ${back.label || "Untitled"} (backwards, ignored)`
            : `Missing (${current.slice(2)})`}
        </option>
      )}
      {later.length ? (
        <optgroup label="Questions">
          {later.map((q, i) => (
            <option key={q.id} value={`q:${q.id}`}>
              {index + i + 2} · {q.label || "Untitled"}
            </option>
          ))}
        </optgroup>
      ) : null}
      {endings.length ? (
        <optgroup label="Endings">
          {endings.map((e, j) => (
            <option key={e.id} value={`e:${e.id}`}>
              E{j + 1} · {e.title || "Untitled"}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

export function RuleCard({
  draft,
  index,
  self,
  n,
  rule,
  sources,
  neverUsed,
  onChange,
  menu,
}: {
  draft: FormDefinition;
  /** The question's index. */
  index: number;
  /** The question's id. */
  self: string;
  n: number;
  rule: Rule & { when: NonNullable<Rule["when"]> };
  sources: Source[];
  /** "All other cases" comes first, so this jump never happens. */
  neverUsed: boolean;
  onChange: (rule: Rule) => void;
  menu: { up?: () => void; down?: () => void; copy?: () => void; remove: () => void };
}) {
  const name = `Rule ${n}`;
  const set = rule.set ?? [];
  const vars = draft.variables ?? [];
  const jump = targetKey(rule.jump);
  const at = draft.questions.findIndex((q) => jump === `q:${q.id}`);
  const backwards = at >= 0 && at <= index;
  const patch = (p: Partial<Rule>) => {
    const next: Rule = { ...rule, ...p };
    for (const k of ["set", "jump"] as const) if (next[k] === undefined) delete next[k];
    onChange(next);
  };
  const setCalcs = (next: Calc[]) => patch({ set: next.length ? next : undefined });
  const firstVar = vars[0];
  const addCalc =
    firstVar && set.length < L.calculationsPerRule
      ? () => setCalcs([...set, { var: firstVar.id, op: "add", value: 1 }])
      : undefined;

  return (
    <div className="rounded-[10px] border border-border bg-card px-3 py-2.5">
      <div className="mb-2 flex min-h-6 items-center gap-1.5 text-xs font-semibold text-subtle-foreground">
        <h4>{name}</h4>
        {backwards ? <Warn>Backwards · ignored</Warn> : null}
        {neverUsed ? <Warn>Never jumps: other cases come first</Warn> : null}
        <span className="ml-auto">
          <RowMenu
            always
            label={`${name} options`}
            items={[
              { label: "Move up", onClick: menu.up },
              { label: "Move down", onClick: menu.down },
              { label: "Duplicate", onClick: menu.copy },
              ...(set.length ? [] : [{ label: "Add a calculation", onClick: addCalc }]),
              { label: "Delete", onClick: menu.remove, destructive: true },
            ]}
          />
        </span>
      </div>
      <div className="grid gap-1.5">
        <div className="flex items-center gap-1.5">
          <Keyword>Go to</Keyword>
          <CompactSelect
            label={`${name}: go to`}
            value={jump}
            grow
            invalid={backwards || undefined}
            onChange={(k) => patch({ jump: targetOf(k) ?? undefined })}
          >
            <option value="" disabled={set.length === 0}>
              Next question
            </option>
            <TargetOptions draft={draft} index={index} current={jump} />
          </CompactSelect>
        </div>
        <ConditionRows
          draft={draft}
          group={rule.when}
          sources={sources}
          self={self}
          name={name}
          keepOne
          onChange={(when) => when && patch({ when })}
        />
        {set.length ? (
          <div className="mt-1.5 grid gap-1.5 border-t border-dashed border-border pt-2">
            {set.map((c, k) => (
              <CalcRow
                // biome-ignore lint/suspicious/noArrayIndexKey: calculations have no ids and are replaced on every edit; the position keeps inputs and focus in place
                key={k}
                draft={draft}
                calc={c}
                name={`${name}, calculation ${k + 1}`}
                self={self}
                last={index}
                keyword={k === 0 ? "Also" : ""}
                onChange={(x) => setCalcs(set.map((y, j) => (j === k ? x : y)))}
                // A rule must keep a calculation or a jump.
                onRemove={
                  set.length === 1 && !rule.jump
                    ? undefined
                    : () => setCalcs(set.filter((_, j) => j !== k))
                }
              />
            ))}
            {addCalc ? (
              <div className="pl-[50px]">
                <AddLink label={`${name}: add calculation`} onClick={addCalc}>
                  Calculation
                </AddLink>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The small red tag: "Backwards · ignored". */
export function Warn({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 rounded-[5px] bg-destructive/10 px-1.5 text-[0.6875rem] font-bold text-destructive">
      {children}
    </span>
  );
}

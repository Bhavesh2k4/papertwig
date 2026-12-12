"use client";

import type { FormDefinition, Question, Rule } from "@papertwig/core";
import { replaceQuestion } from "@papertwig/core/form-edit";
import {
  addAlwaysCalc,
  addCard,
  alwaysCalcs,
  canAddAlwaysCalc,
  duplicateRule,
  jumpNeverUsed,
  removeCalc,
  ruleSlots,
  setFallback,
  swapRules,
  updateCalc,
} from "@papertwig/core/form-logic-view";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { PlusIcon } from "lucide-react";
import type * as React from "react";
import type { Edit } from "./builder";
import { CalcRow } from "./calc-row";
import { ConditionRows, defaultCondition, type Source, sourcesUpTo } from "./condition-editor";
import { HelpTip, SwitchField } from "./controls";
import { AddLink, CompactSelect, Keyword } from "./logic-controls";
import { Tile } from "./narrow-build";
import { questionUpdate } from "./question-settings";
import { RuleCard, TargetOptions, targetKey, targetOf } from "./rule-card";

// The Logic panel for one question (owner's Logic mockups): what happens after it (rule
// cards, then "All other cases go to"), when it is shown, and calculations that run on
// every answer. The cards, the fallback and "On answer" are views of the same rules list
// (packages/core form-logic-view), so walk() still reads it top to bottom.

export function LogicEditor({
  draft,
  edit,
  question: q,
  index,
  onSettings,
}: {
  draft: FormDefinition;
  edit: Edit;
  question: Question;
  index: number;
  /** Opens Form settings, where variables are added. */
  onSettings: () => void;
}) {
  const update = questionUpdate(edit, q.id);
  // Works on the rules as they are in the latest draft, so quick edits never undo each other.
  const editRules = (fn: (rules: Rule[]) => Rule[]) =>
    edit((d) => {
      const now = d.questions.find((x) => x.id === q.id);
      if (!now) return d;
      const { rules: _old, ...rest } = now;
      const next = fn(now.rules ?? []);
      return replaceQuestion(d, (next.length ? { ...rest, rules: next } : rest) as Question);
    });
  const rules = q.rules ?? [];
  const slots = ruleSlots(rules);
  const before = sourcesUpTo(draft, index - 1);
  const upToHere = sourcesUpTo(draft, index);
  const fresh = newCard(draft, index, upToHere);
  const vars = draft.variables ?? [];
  const firstVar = vars[0];
  const fallback = slots.fallback === null ? undefined : rules[slots.fallback];
  const always = alwaysCalcs(rules);
  const next = draft.questions[index + 1];

  return (
    <>
      <div className="flex items-center gap-2 border-b border-divider px-4 pt-3.5 pb-3">
        <Tile item={{ kind: "question", q }} size="sm" />
        <h2 className="min-w-0 truncate text-[0.8125rem] font-semibold">
          {index + 1} · {q.label || "Untitled"}
        </h2>
      </div>

      <Section
        title="After this question"
        help="Rules are checked top to bottom. The first one that matches wins."
        first
      >
        {slots.cards.length ? (
          <ol className="grid gap-2.5">
            {slots.cards.map((r, k) => {
              const rule = rules[r];
              if (!rule?.when) return null;
              const prev = slots.cards[k - 1];
              const after = slots.cards[k + 1];
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: rules have no ids and are replaced on every edit; the position keeps inputs and focus in place
                <li key={k}>
                  <RuleCard
                    draft={draft}
                    index={index}
                    self={q.id}
                    n={k + 1}
                    rule={{ ...rule, when: rule.when }}
                    sources={upToHere}
                    neverUsed={jumpNeverUsed(rules, r)}
                    onChange={(x) => editRules((rs) => rs.map((y, j) => (j === r ? x : y)))}
                    menu={{
                      up:
                        prev === undefined
                          ? undefined
                          : () => editRules((rs) => swapRules(rs, r, prev)),
                      down:
                        after === undefined
                          ? undefined
                          : () => editRules((rs) => swapRules(rs, r, after)),
                      copy:
                        rules.length < L.rulesPerQuestion
                          ? () => editRules((rs) => duplicateRule(rs, r))
                          : undefined,
                      remove: () => editRules((rs) => rs.filter((_, j) => j !== r)),
                    }}
                  />
                </li>
              );
            })}
          </ol>
        ) : null}
        <Button
          variant="outline"
          className="mt-2.5 h-[34px] w-full text-[0.8125rem] font-semibold"
          disabled={!fresh || rules.length >= L.rulesPerQuestion}
          onClick={() => fresh && editRules((rs) => addCard(rs, fresh))}
        >
          <PlusIcon aria-hidden /> Add rule
        </Button>
        {!fresh ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Rules need a later question, an ending or a variable.
          </p>
        ) : null}
        <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-[10px] bg-muted px-3 py-2.5">
          <Keyword className="w-auto">All other cases go to</Keyword>
          <span className="ml-auto max-w-full min-w-0">
            <CompactSelect
              label="All other cases go to"
              value={targetKey(fallback?.jump)}
              disabled={!fallback && rules.length >= L.rulesPerQuestion}
              onChange={(k) => editRules((rs) => setFallback(rs, targetOf(k)))}
            >
              <option value="">{next ? `${index + 2} · Next question` : "End of the form"}</option>
              <TargetOptions draft={draft} index={index} current={targetKey(fallback?.jump)} />
            </CompactSelect>
          </span>
        </div>
      </Section>

      <Section title="Show this question" help="Hide this question unless earlier answers match.">
        <SwitchField
          label="Only when conditions are met"
          checked={q.showIf !== undefined}
          disabled={q.showIf === undefined && before.length === 0}
          hint={
            before.length === 0 && q.showIf === undefined
              ? "Needs an earlier question, a hidden field or a variable."
              : undefined
          }
          onChange={(on) => {
            const first = before[0];
            if (!on) update({ showIf: undefined });
            else if (first)
              update({ showIf: { match: "all", conditions: [defaultCondition(first)] } });
          }}
        />
        {q.showIf ? (
          <div className="mt-1.5">
            <ConditionRows
              draft={draft}
              group={q.showIf}
              sources={before}
              name="Show when"
              onChange={(showIf) => update({ showIf })}
            />
          </div>
        ) : null}
      </Section>

      <Section title="On answer" help="Change a variable whenever this question is answered.">
        {always.length ? (
          <div className="mb-2 grid gap-1.5">
            {always.map(({ rule: r, calc: k }, i) => {
              const c = rules[r]?.set?.[k];
              if (!c) return null;
              return (
                <CalcRow
                  key={`${r}:${k}`}
                  draft={draft}
                  calc={c}
                  name={`On answer, calculation ${i + 1}`}
                  self={q.id}
                  last={index}
                  onChange={(x) => editRules((rs) => updateCalc(rs, r, k, x))}
                  onRemove={() => editRules((rs) => removeCalc(rs, r, k))}
                />
              );
            })}
          </div>
        ) : null}
        <AddLink
          label="On answer: add calculation"
          disabled={
            !firstVar || !canAddAlwaysCalc(rules, L.rulesPerQuestion, L.calculationsPerRule)
          }
          onClick={() =>
            firstVar &&
            editRules((rs) =>
              addAlwaysCalc(rs, { var: firstVar.id, op: "add", value: 1 }, L.calculationsPerRule),
            )
          }
        >
          Calculation
        </AddLink>
        {vars.length === 0 ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            Calculations change a variable.{" "}
            <button
              type="button"
              onClick={onSettings}
              className="font-semibold text-foreground underline underline-offset-3 outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring"
            >
              Add a variable in Settings
            </button>
          </p>
        ) : null}
      </Section>
    </>
  );
}

/** A section of the panel: a 13px heading with a (?) and a rule above. */
function Section({
  title,
  help,
  first,
  children,
}: {
  title: string;
  help: string;
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={first ? "px-4 py-3.5" : "border-t border-divider p-4"}>
      <div
        className={first ? "mb-2.5 flex items-center gap-1.5" : "mb-1.5 flex items-center gap-1.5"}
      >
        <h3 className="text-[0.8125rem] font-semibold">{title}</h3>
        <HelpTip label={title}>{help}</HelpTip>
      </div>
      {children}
    </section>
  );
}

/**
 * A new card that passes the schema as it is: a condition on this question's answer, going
 * to the question after next or the first ending; or, when there is nowhere to go, adding
 * to the first variable. Null when it can do neither.
 */
function newCard(draft: FormDefinition, index: number, sources: Source[]): Rule | null {
  const q = draft.questions[index];
  const own = sources.find((s) => s.key === `answer:${q?.id}`) ?? sources[0];
  if (!own) return null;
  const when = { match: "all" as const, conditions: [defaultCondition(own)] };
  const later = draft.questions[index + 2];
  const ending = draft.endings?.[0];
  if (later) return { when, jump: { question: later.id } };
  if (ending) return { when, jump: { ending: ending.id } };
  const v = draft.variables?.[0];
  if (v) return { when, set: [{ var: v.id, op: "add", value: 1 }] };
  const nextQ = draft.questions[index + 1];
  if (nextQ) return { when, jump: { question: nextQ.id } };
  return null;
}

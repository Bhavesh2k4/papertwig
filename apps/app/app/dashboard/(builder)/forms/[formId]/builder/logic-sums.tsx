"use client";

import type { FormDefinition, Question, Rule } from "@papertwig/core";
import { addVariable } from "@papertwig/core/form-edit";
import { kindOf } from "@papertwig/core/form-logic";
import { ANY, type Logic, optionsOf } from "@papertwig/core/form-logic-view";
import { useState } from "react";
import type { Edit } from "./builder";
import { CalcRow } from "./calc-row";
import { Conditions, newCondition } from "./logic-conditions";
import { AddLink, CompactNumber, CompactSelect } from "./logic-controls";
import { isUnfinishedRule, Unfinished } from "./logic-rules";

// What a question's answers do to a variable: a number for each answer ("Add to score"),
// and for anything else a calculation ("Multiply price by this answer"), with "only if" when
// it should not always run.

type Change = (fn: (l: Logic) => Partial<Logic>) => void;

export function Points({
  draft,
  edit,
  q,
  logic,
  change,
}: {
  draft: FormDefinition;
  edit: Edit;
  q: Question;
  logic: Logic;
  change: Change;
}) {
  const vars = draft.variables ?? [];
  const has = vars.find((v) => Object.values(logic.points).some((p) => p[v.id]))?.id;
  const [open, setOpen] = useState(has !== undefined);
  const [picked, setPicked] = useState(has);
  const v = (vars.find((x) => x.id === picked) ?? vars.find((x) => x.id === has) ?? vars[0])?.id;
  if (!v || !(open || has))
    return (
      <div className="border-t border-border px-4 py-1.5">
        <AddLink
          label="Add to a score"
          onClick={() => {
            if (!v) edit(addVariable);
            setOpen(true);
          }}
        >
          Add to a score
        </AddLink>
      </div>
    );
  const options = optionsOf(q);
  const list = options.length ? options : [{ id: ANY, label: "when answered" }];
  return (
    <div className="grid gap-2.5 border-t border-border p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <h3>Add to{vars.length > 1 ? "" : ` ${v}`}</h3>
        {vars.length > 1 ? (
          <CompactSelect label="Add to: variable" value={v} onChange={setPicked}>
            {vars.map((x) => (
              <option key={x.id} value={x.id}>
                {x.id}
              </option>
            ))}
          </CompactSelect>
        ) : null}
      </div>
      <ul className="grid max-h-80 gap-1.5 overflow-y-auto p-0.5">
        {list.map((o) => (
          <li key={o.id} className="flex items-center gap-3 text-sm">
            <CompactNumber
              key={v}
              label={`${o.label || "Untitled"}: points`}
              value={logic.points[o.id]?.[v] ?? 0}
              onChange={(n) =>
                change((l) => ({
                  points: { ...l.points, [o.id]: { ...l.points[o.id], [v]: n ?? 0 } },
                }))
              }
            />
            <span className="min-w-0 break-words">{o.label || "Untitled"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Sums({
  draft,
  edit,
  index,
  q,
  logic,
  change,
  about,
  never,
}: {
  draft: FormDefinition;
  edit: Edit;
  index: number;
  q: Question;
  logic: Logic;
  change: Change;
  about: (n: number) => string[];
  /** Why calculation `n` never happens, if it never does. */
  never: (n: number) => string | null;
}) {
  const { sums } = logic;
  const set = (n: number, rule: Rule | null) =>
    change((l) => ({ sums: l.sums.flatMap((s, k) => (k !== n ? [s] : rule ? [rule] : [])) }));
  const add = () => {
    // The variable is made first, so the calculation has one to change.
    const made = draft.variables?.length ? draft : addVariable(draft);
    const id = made.variables?.[0]?.id;
    if (!id) return;
    if (made !== draft) edit(addVariable);
    const value = kindOf(q) === "number" ? { answer: q.id } : 1;
    change((l) => ({ sums: [...l.sums, { set: [{ var: id, op: "add", value }] }] }));
  };
  return (
    <>
      {sums.length ? (
        <div className="grid gap-2.5 border-t border-border p-4 pb-2">
          <h3 className="text-sm font-semibold">Calculate</h3>
          {sums.map((rule, n) => {
            const name = `Calculation ${n + 1}`;
            const calcs = rule.set ?? [];
            const first = newCondition(draft, index);
            return (
              <fieldset
                // biome-ignore lint/suspicious/noArrayIndexKey: rules have no ids; every field in one follows its value
                key={n}
                aria-label={name}
                className="grid min-w-0 gap-2 rounded-sm bg-background p-3"
              >
                {calcs.map((c, k) => {
                  const rest = calcs.filter((_, j) => j !== k);
                  return (
                    <CalcRow
                      // biome-ignore lint/suspicious/noArrayIndexKey: as above
                      key={k}
                      draft={draft}
                      calc={c}
                      name={calcs.length > 1 ? `${name}, part ${k + 1}` : name}
                      self={q.id}
                      last={index}
                      onChange={(x) =>
                        set(n, { ...rule, set: calcs.map((y, j) => (j === k ? x : y)) })
                      }
                      onRemove={() => set(n, rest.length ? { ...rule, set: rest } : null)}
                    />
                  );
                })}
                {rule.when ? (
                  <div className="grid min-w-0 gap-2">
                    <span className="text-sm">only if</span>
                    <Conditions
                      draft={draft}
                      index={index}
                      group={rule.when}
                      name={name}
                      onChange={(when) => set(n, { ...rule, when })}
                      onClear={() => set(n, { set: calcs })}
                    />
                  </div>
                ) : first ? (
                  <AddLink
                    label={`${name}: only if`}
                    onClick={() =>
                      set(n, { when: { match: "all", conditions: [first] }, set: calcs })
                    }
                  >
                    Only if
                  </AddLink>
                ) : null}
                {[...about(n), never(n)]
                  .flatMap((m) => m ?? [])
                  .map((m) => (
                    <p key={m} role="alert" className="text-[0.8125rem] text-destructive">
                      {m}
                    </p>
                  ))}
                {isUnfinishedRule(rule) ? <Unfinished /> : null}
              </fieldset>
            );
          })}
        </div>
      ) : null}
      <div className={sums.length ? "px-4 pb-1.5" : "border-t border-border px-4 py-1.5"}>
        <AddLink label="Add a calculation" onClick={add}>
          {sums.length ? "Another calculation" : "Add a calculation"}
        </AddLink>
      </div>
    </>
  );
}

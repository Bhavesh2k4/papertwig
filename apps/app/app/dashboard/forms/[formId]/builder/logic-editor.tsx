"use client";

import type { Calc, FormDefinition, Question, Rule } from "@papertwig/core";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { defaultCondition, GroupEditor, sourcesUpTo } from "./condition-editor";
import { Group, SelectField, SwitchField } from "./controls";
import { ExpressionEditor } from "./expression-editor";
import type { Update } from "./question-settings";

const CALC_NAMES: Record<Calc["op"], string> = {
  set: "Set to",
  add: "Add",
  subtract: "Subtract",
  multiply: "Multiply by",
  divide: "Divide by",
};

// Show/hide and rules for one question. Show-if may use earlier questions; rules run after
// the question is answered, so they may also use this one. A rule calculates, jumps, or
// both; jumps go to a later question or an ending (checkLogic flags anything else).
export function LogicEditor({
  draft,
  question: q,
  index,
  update,
}: {
  draft: FormDefinition;
  question: Question;
  index: number;
  update: Update;
}) {
  const before = sourcesUpTo(draft, index - 1);
  const upToHere = sourcesUpTo(draft, index);
  const rules = q.rules ?? [];
  const setRules = (next: Rule[]) => update({ rules: next.length ? next : undefined });
  const fresh = newRule(draft, index);

  return (
    <>
      <Group title="Show this question">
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
          <GroupEditor
            draft={draft}
            title="Show when"
            group={q.showIf}
            sources={before}
            onChange={(showIf) => update({ showIf })}
            onRemove={() => update({ showIf: undefined })}
          />
        ) : null}
      </Group>

      <Group
        title="Rules after this question"
        action={
          <Button
            size="xs"
            variant="outline"
            disabled={!fresh || rules.length >= L.rulesPerQuestion}
            onClick={() => fresh && setRules([...rules, fresh])}
          >
            <PlusIcon aria-hidden /> Add rule
          </Button>
        }
      >
        {!fresh ? (
          <p className="text-xs text-muted-foreground">
            Rules need a later question, an ending or a variable. Add endings and variables in Form
            settings.
          </p>
        ) : null}
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No rules: the form goes on to the next question.
          </p>
        ) : (
          <ol className="grid gap-3">
            {rules.map((rule, r) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rules have no ids and are replaced on every edit, so the position is the key that keeps inputs and focus in place
              <li key={r}>
                <RuleEditor
                  n={r + 1}
                  rule={rule}
                  draft={draft}
                  index={index}
                  sources={upToHere}
                  onChange={(next) => setRules(rules.map((x, j) => (j === r ? next : x)))}
                  onRemove={() => setRules(rules.filter((_, j) => j !== r))}
                />
              </li>
            ))}
          </ol>
        )}
      </Group>
    </>
  );
}

/** Names a jump target that is no longer allowed here, so the owner can see what to fix. */
function unavailable(draft: FormDefinition, key: string): string {
  const id = key.slice(2);
  const i = draft.questions.findIndex((q) => q.id === id);
  const q = draft.questions[i];
  return q ? `${i + 1}. ${q.label} (not after this question)` : `Missing (${id})`;
}

/** A rule that passes the schema as it is, or null when nothing can be its action. */
function newRule(draft: FormDefinition, index: number): Rule | null {
  const ending = draft.endings?.[0];
  if (ending) return { jump: { ending: ending.id } };
  const later = draft.questions[index + 2] ?? draft.questions[index + 1];
  if (later) return { jump: { question: later.id } };
  const v = draft.variables?.[0];
  if (v) return { set: [{ var: v.id, op: "add", value: 1 }] };
  return null;
}

function RuleEditor({
  n,
  rule,
  draft,
  index,
  sources,
  onChange,
  onRemove,
}: {
  n: number;
  rule: Rule;
  draft: FormDefinition;
  index: number;
  sources: ReturnType<typeof sourcesUpTo>;
  onChange: (rule: Rule) => void;
  onRemove: () => void;
}) {
  const set = rule.set ?? [];
  const vars = draft.variables ?? [];
  const jumpKey = !rule.jump
    ? ""
    : "ending" in rule.jump
      ? `e:${rule.jump.ending}`
      : `q:${rule.jump.question}`;
  const later = draft.questions.slice(index + 1);
  const known =
    jumpKey === "" ||
    later.some((q) => jumpKey === `q:${q.id}`) ||
    (draft.endings ?? []).some((e) => jumpKey === `e:${e.id}`);
  const patch = (p: Partial<Rule>) => {
    const next: Rule = { ...rule, ...p };
    for (const k of ["when", "set", "jump"] as const) if (next[k] === undefined) delete next[k];
    onChange(next);
  };
  const first = sources[0];

  return (
    <div className="grid gap-3 rounded-xl border-2 border-input p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-bold">Rule {n}</h4>
        <Button variant="ghost" size="icon-sm" aria-label={`Delete rule ${n}`} onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </div>

      <SwitchField
        label={`Rule ${n}: only when conditions are met`}
        checked={rule.when !== undefined}
        disabled={!first}
        onChange={(on) =>
          patch({
            when: on && first ? { match: "all", conditions: [defaultCondition(first)] } : undefined,
          })
        }
      />
      {rule.when ? (
        <GroupEditor
          draft={draft}
          title={`Rule ${n}`}
          group={rule.when}
          sources={sources}
          onChange={(when) => patch({ when })}
          onRemove={() => patch({ when: undefined })}
        />
      ) : null}

      <div className="grid gap-2">
        <p className="text-sm font-semibold">Calculations</p>
        {set.map((c, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: calculations have no ids and are replaced on every edit, so the position is the key that keeps inputs and focus in place
          <div key={k} className="grid gap-2 rounded-xl bg-muted p-3">
            <SelectField
              label={`Rule ${n}, calculation ${k + 1}: variable`}
              value={c.var}
              onChange={(v) => patch({ set: set.map((x, j) => (j === k ? { ...x, var: v } : x)) })}
            >
              {vars.some((v) => v.id === c.var) ? null : (
                <option value={c.var}>Not available ({c.var})</option>
              )}
              {vars.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id}
                </option>
              ))}
            </SelectField>
            <SelectField
              label={`Rule ${n}, calculation ${k + 1}: change`}
              value={c.op}
              onChange={(op) =>
                patch({ set: set.map((x, j) => (j === k ? { ...x, op: op as Calc["op"] } : x)) })
              }
            >
              {(Object.keys(CALC_NAMES) as Calc["op"][]).map((op) => (
                <option key={op} value={op}>
                  {CALC_NAMES[op]}
                </option>
              ))}
            </SelectField>
            <ExpressionEditor
              label={`Rule ${n}, calculation ${k + 1}: by`}
              value={c.value}
              draft={draft}
              last={index}
              onChange={(value) =>
                patch({ set: set.map((x, j) => (j === k ? { ...x, value } : x)) })
              }
            />
            <Button
              variant="ghost"
              size="xs"
              className="justify-self-start"
              // A rule must keep a calculation or a jump.
              disabled={set.length === 1 && !rule.jump}
              onClick={() => {
                const next = set.filter((_, j) => j !== k);
                patch({ set: next.length ? next : undefined });
              }}
            >
              <XIcon aria-hidden /> Remove calculation {k + 1}
            </Button>
          </div>
        ))}
        <Button
          variant="outline"
          size="xs"
          className="justify-self-start"
          disabled={vars.length === 0 || set.length >= L.calculationsPerRule}
          onClick={() => {
            const v = vars[0];
            if (v) patch({ set: [...set, { var: v.id, op: "add", value: 1 }] });
          }}
        >
          <PlusIcon aria-hidden /> Add calculation
        </Button>
        {vars.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Add a variable in Form settings to calculate.
          </p>
        ) : null}
      </div>

      <SelectField
        label={`Rule ${n}: then`}
        value={jumpKey}
        onChange={(k) => {
          if (k === "") return patch({ jump: undefined });
          const [type, id = ""] = [k.slice(0, 1), k.slice(2)];
          patch({ jump: type === "e" ? { ending: id } : { question: id } });
        }}
      >
        <option value="" disabled={set.length === 0}>
          Go on to the next question
        </option>
        {known ? null : <option value={jumpKey}>{unavailable(draft, jumpKey)}</option>}
        {later.length ? (
          <optgroup label="Jump to question">
            {later.map((q) => (
              <option key={q.id} value={`q:${q.id}`}>
                {draft.questions.indexOf(q) + 1}. {q.label}
              </option>
            ))}
          </optgroup>
        ) : null}
        {(draft.endings ?? []).length ? (
          <optgroup label="End with">
            {(draft.endings ?? []).map((e) => (
              <option key={e.id} value={`e:${e.id}`}>
                {e.title}
              </option>
            ))}
          </optgroup>
        ) : null}
      </SelectField>
    </div>
  );
}

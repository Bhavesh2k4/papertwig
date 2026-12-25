"use client";

import type {
  AnswerKind,
  Condition,
  ConditionGroup,
  ConditionOp,
  FormDefinition,
} from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import { kindOf, OPERATORS, VARIABLE_OPS } from "@papertwig/core/form-logic";
import { optionsOf } from "@papertwig/core/form-logic-view";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import {
  AddLink,
  AndOr,
  CompactNumber,
  CompactSelect,
  CompactText,
  RemoveButton,
} from "./logic-controls";

// A rule's conditions, one under the other: "[This answer] [is] (Shop)", "and | or", then
// "[score] [at least] [10]". Each may look at this question's answer, an earlier one, a
// variable or a hidden field; one "and" or "or" joins them all.

type Kind = AnswerKind | "variable";
type Source = { key: string; left: Condition["left"]; label: string; kind: Kind };
const GROUPS = ["Earlier answers", "Variables", "Hidden fields"] as const;

const NAMES: Record<ConditionOp, string> = {
  answered: "is answered",
  not_answered: "is left empty",
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "doesn't contain",
  gt: "more than",
  gte: "at least",
  lt: "less than",
  lte: "at most",
  any_of: "is",
  all_of: "includes all of",
  none_of: "is not",
};
const SPECIAL: Partial<Record<Kind, Partial<Record<ConditionOp, string>>>> = {
  choices: { any_of: "includes", none_of: "doesn't include" },
  date: { gt: "after", gte: "from", lt: "before", lte: "until" },
};

const keyOf = (left: Condition["left"]) =>
  "answer" in left
    ? `answer:${left.answer}`
    : "hidden" in left
      ? `hidden:${left.hidden}`
      : `var:${left.var}`;

const opsFor = (kind: Kind) => (kind === "variable" ? VARIABLE_OPS : OPERATORS[kind]);
const takesValue = (op: ConditionOp) => op !== "answered" && op !== "not_answered";

/** A check with nothing picked or typed yet. */
export const isUnfinished = (c: Condition) => takesValue(c.op) && c.value === undefined;

/** What a rule on question `i` may look at besides that question's answer. */
function sourcesFor(draft: FormDefinition, i: number): Record<(typeof GROUPS)[number], Source[]> {
  return {
    "Earlier answers": draft.questions.slice(0, i).map((q, k) => ({
      key: `answer:${q.id}`,
      left: { answer: q.id },
      label: `${k + 1}. ${questionName(q)}`,
      kind: kindOf(q),
    })),
    Variables: (draft.variables ?? []).map((v) => ({
      key: `var:${v.id}`,
      left: { var: v.id },
      label: v.id,
      kind: "variable",
    })),
    "Hidden fields": (draft.hiddenFields ?? []).map((h) => ({
      key: `hidden:${h.id}`,
      left: { hidden: h.id },
      label: h.id,
      kind: "text",
    })),
  };
}

function firstCheck({ kind, left }: Pick<Source, "kind" | "left">, required = false): Condition {
  if (kind === "choice" || kind === "choices") return { left, op: "any_of" };
  if (kind === "number" || kind === "variable" || kind === "date") return { left, op: "gte" };
  // A required answer is always there, so asking whether it is would say nothing.
  return required && kind === "text" ? { left, op: "contains" } : { left, op: "answered" };
}

/** The check a new rule on question `i` starts with: its own answer. */
export function newCondition(draft: FormDefinition, i: number): Condition | null {
  const q = draft.questions[i];
  return q ? firstCheck({ kind: kindOf(q), left: { answer: q.id } }, q.required) : null;
}

export function Conditions({
  draft,
  index,
  group,
  name,
  own = true,
  taken,
  onChange,
  onClear,
}: {
  draft: FormDefinition;
  /** The question's index: conditions look at it and what comes before it. */
  index: number;
  group: ConditionGroup;
  /** Names every control: "Rule 1". */
  name: string;
  /** False for "Only asked if", which is decided before the question is answered. */
  own?: boolean;
  /** Answers another rule already has. */
  taken?: ReadonlySet<string> | undefined;
  onChange: (group: ConditionGroup) => void;
  /** Lets the only condition go, where a rule can do without. */
  onClear?: () => void;
}) {
  const sources = sourcesFor(draft, index);
  const q = draft.questions[index];
  const self: Source | null =
    own && q
      ? { key: `answer:${q.id}`, left: { answer: q.id }, label: "This answer", kind: kindOf(q) }
      : null;
  const list = [...(self ? [self] : []), ...GROUPS.flatMap((g) => sources[g])];
  // "and" is mostly about something else: start with one no condition looks at yet.
  const free = [...list.slice(self ? 1 : 0).toReversed(), ...(self ? [self] : [])];
  const fresh = free.find((s) => !group.conditions.some((c) => keyOf(c.left) === s.key)) ?? free[0];
  const set = (conditions: Condition[]) => onChange({ ...group, conditions });

  return (
    <div className="grid min-w-0 flex-1 gap-2">
      {group.conditions.map((c, k) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no ids; the place (with what it looks at) keeps inputs and focus
        <div key={`${k}-${keyOf(c.left)}`} className="grid gap-2">
          {k === 1 ? (
            <AndOr
              label={`${name}: how conditions combine`}
              value={group.match}
              onChange={(match) => onChange({ ...group, match })}
            />
          ) : k > 1 ? (
            <span className="text-[0.8125rem] text-muted-foreground">
              {group.match === "all" ? "and" : "or"}
            </span>
          ) : null}
          <div className="flex min-w-0 items-start gap-1">
            <ConditionRow
              draft={draft}
              name={`${name}, condition ${k + 1}`}
              condition={c}
              self={self}
              sources={sources}
              // Only the same "is" twice: "is not" and "includes all of" are other rules.
              taken={c.op === "any_of" ? taken : undefined}
              onChange={(x) => set(group.conditions.map((y, j) => (j === k ? x : y)))}
            />
            {group.conditions.length > 1 || onClear ? (
              <RemoveButton
                className="mt-1 pointer-coarse:mt-0"
                label={`Remove condition ${k + 1} of ${name}`}
                onClick={() =>
                  group.conditions.length > 1
                    ? set(group.conditions.filter((_, j) => j !== k))
                    : onClear?.()
                }
              />
            ) : null}
          </div>
        </div>
      ))}
      {fresh && group.conditions.length < L.conditionsPerGroup ? (
        <AddLink
          label={`${name}: add condition`}
          onClick={() => set([...group.conditions, firstCheck(fresh)])}
        >
          And / or
        </AddLink>
      ) : null}
    </div>
  );
}

function ConditionRow({
  draft,
  name,
  condition: c,
  self,
  sources,
  taken,
  onChange,
}: {
  draft: FormDefinition;
  name: string;
  condition: Condition;
  self: Source | null;
  sources: ReturnType<typeof sourcesFor>;
  taken?: ReadonlySet<string> | undefined;
  onChange: (c: Condition) => void;
}) {
  const key = keyOf(c.left);
  const list = [...(self ? [self] : []), ...GROUPS.flatMap((g) => sources[g])];
  const source = list.find((s) => s.key === key);
  const ops = source ? opsFor(source.kind) : [];
  const setValue = (value: Condition["value"]) =>
    onChange(value === undefined ? { left: c.left, op: c.op } : { ...c, value });
  const option = (s: Source) => (
    <option key={s.key} value={s.key}>
      {s.label}
    </option>
  );
  const value = `${name}: value`;
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
      <CompactSelect
        label={`${name}: look at`}
        value={key}
        invalid={!source}
        className="max-w-full"
        onChange={(k) => {
          const next = list.find((s) => s.key === k);
          if (next) onChange(firstCheck(next));
        }}
      >
        {source ? null : <option value={key}>{notHere(draft, c.left)}</option>}
        {self ? option(self) : null}
        {GROUPS.map((g) =>
          sources[g].length ? (
            <optgroup key={g} label={g}>
              {sources[g].map(option)}
            </optgroup>
          ) : null,
        )}
      </CompactSelect>
      {source ? (
        <CompactSelect
          label={`${name}: check`}
          value={c.op}
          invalid={!ops.includes(c.op)}
          onChange={(k) => {
            const op = ops.find((x) => x === k);
            if (!op) return;
            const keep = takesValue(op) && ops.includes(c.op) && c.value !== undefined;
            onChange(keep ? { ...c, op } : { left: c.left, op });
          }}
        >
          {ops.includes(c.op) ? null : <option value={c.op}>Pick a check</option>}
          {ops.map((op) => (
            <option key={op} value={op}>
              {SPECIAL[source.kind]?.[op] ?? NAMES[op]}
            </option>
          ))}
        </CompactSelect>
      ) : null}
      {!source || !ops.includes(c.op) || !takesValue(c.op) ? null : source.kind === "number" ||
        source.kind === "variable" ? (
        <CompactNumber
          label={value}
          className="w-16"
          value={typeof c.value === "number" ? c.value : undefined}
          onChange={setValue}
        />
      ) : source.kind === "choice" || source.kind === "choices" ? (
        <Answers
          label={value}
          options={draft.questions.flatMap((q) => (`answer:${q.id}` === key ? optionsOf(q) : []))}
          value={Array.isArray(c.value) ? c.value : []}
          taken={source === self ? taken : undefined}
          onChange={(ids) => setValue(ids.length ? ids : undefined)}
        />
      ) : (
        <CompactText
          label={value}
          type={source.kind === "date" ? "date" : "text"}
          value={typeof c.value === "string" ? c.value : ""}
          maxLength={L.optionChars}
          onChange={(v) => setValue(v.trim() === "" ? undefined : v)}
        />
      )}
    </div>
  );
}

/** A choice's answers as buttons to press; one another rule has is off. */
function Answers({
  label,
  options,
  value,
  taken,
  onChange,
}: {
  label: string;
  options: { id: string; label: string }[];
  value: string[];
  taken?: ReadonlySet<string> | undefined;
  onChange: (ids: string[]) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: pressed-state buttons in a line, named as one group
    <div
      role="group"
      aria-label={label}
      className="flex max-h-48 w-full min-w-0 flex-wrap gap-1.5 overflow-y-auto p-0.5"
    >
      {options.map((o) => {
        const on = value.includes(o.id);
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={on}
            disabled={!on && taken?.has(o.id)}
            onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
            className="min-h-8 max-w-full rounded-sm border border-input/50 bg-card px-2.5 py-0.5 text-left text-sm break-words outline-none hover:border-tool focus-visible:ring-2 focus-visible:ring-ring disabled:border-border disabled:text-muted-foreground disabled:opacity-60 aria-pressed:border-tool aria-pressed:bg-tool-tint aria-pressed:font-medium pointer-coarse:min-h-11"
          >
            {o.label || "Untitled"}
          </button>
        );
      })}
    </div>
  );
}

/** Names what a condition looks at when it may not be used here: a later question, say. */
function notHere(draft: FormDefinition, left: Condition["left"]): string {
  if (!("answer" in left)) return `${"var" in left ? left.var : left.hidden} (deleted)`;
  const i = draft.questions.findIndex((q) => q.id === left.answer);
  const q = draft.questions[i];
  return q ? `${i + 1}. ${questionName(q)} (comes later)` : "A deleted question";
}

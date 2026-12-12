"use client";

import type {
  AnswerKind,
  Condition,
  ConditionGroup,
  ConditionOp,
  FormDefinition,
} from "@papertwig/core";
import { kindOf, OPERATORS, VARIABLE_OPS } from "@papertwig/core/form-logic";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import {
  AddLink,
  AndOr,
  CompactNumber,
  CompactSelect,
  CompactText,
  Keyword,
  OptionPicker,
  RemoveButton,
} from "./logic-controls";

// Conditions in a line each (owner's Logic mockups): "when [is] [A friend told me]", then
// "and | or", then more conditions under it. A condition on the question's own answer does
// not name the question; any other names it first ("[2 Email] [contains] [@acme.com]").

type Kind = AnswerKind | "variable";
export type Source = {
  key: string;
  left: Condition["left"];
  group: "Questions" | "Hidden fields" | "Variables";
  label: string;
  kind: Kind;
  options?: { id: string; label: string }[];
};

const OP_NAMES: Record<ConditionOp, string> = {
  answered: "is answered",
  not_answered: "is not answered",
  equals: "is",
  not_equals: "is not",
  contains: "contains",
  not_contains: "does not contain",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  any_of: "is",
  all_of: "has all of",
  none_of: "is not",
};

const keyOf = (left: Condition["left"]) =>
  "answer" in left
    ? `answer:${left.answer}`
    : "hidden" in left
      ? `hidden:${left.hidden}`
      : `var:${left.var}`;

/** What a condition may look at: questions up to index `last`, hidden fields and variables. */
export function sourcesUpTo(draft: FormDefinition, last: number): Source[] {
  const out: Source[] = draft.questions.slice(0, last + 1).map((q, i) => ({
    key: `answer:${q.id}`,
    left: { answer: q.id },
    group: "Questions",
    label: `${i + 1} · ${q.label || "Untitled"}`,
    kind: kindOf(q),
    ...("options" in q ? { options: q.options.map((o) => ({ id: o.id, label: o.label })) } : {}),
  }));
  for (const h of draft.hiddenFields ?? []) {
    out.push({
      key: `hidden:${h.id}`,
      left: { hidden: h.id },
      group: "Hidden fields",
      label: h.id,
      kind: "text",
    });
  }
  for (const v of draft.variables ?? []) {
    out.push({
      key: `var:${v.id}`,
      left: { var: v.id },
      group: "Variables",
      label: v.id,
      kind: "variable",
    });
  }
  return out;
}

const opsFor = (kind: Kind) => (kind === "variable" ? VARIABLE_OPS : OPERATORS[kind]);
const takesValue = (op: ConditionOp) => op !== "answered" && op !== "not_answered";

/** A new condition on `source`: its first option for a choice, else the first check. */
export function defaultCondition(source: Source): Condition {
  const first = source.options?.[0];
  if ((source.kind === "choice" || source.kind === "choices") && first)
    return { left: source.left, op: "any_of", value: [first.id] };
  const op = opsFor(source.kind)[0] ?? "answered";
  return takesValue(op) ? { left: source.left, op, value: 0 } : { left: source.left, op };
}

/** Names what a condition looks at when it may not be used here (a later question, say). */
function unavailableSource(draft: FormDefinition, key: string): string {
  const [type, id = ""] = key.split(":");
  const i = draft.questions.findIndex((q) => q.id === id);
  const q = draft.questions[i];
  if (type === "answer" && q) return `${i + 1} · ${q.label} (not before here)`;
  return `Missing (${id})`;
}

export function ConditionRows({
  draft,
  group,
  sources,
  self,
  name,
  keyword = "when",
  keepOne,
  onChange,
}: {
  draft: FormDefinition;
  group: ConditionGroup;
  sources: Source[];
  /** The question these conditions belong to: its own answer is not named. */
  self?: string;
  /** Names every control: "Rule 1", "Show when". */
  name: string;
  keyword?: string;
  /** Keep at least one condition (a rule card); else removing the last one clears them. */
  keepOne?: boolean;
  onChange: (group: ConditionGroup | undefined) => void;
}) {
  const own = sources.find((s) => s.key === `answer:${self}`);
  const usesOwn = group.conditions.some((c) => "answer" in c.left && c.left.answer === self);
  const next = own && !usesOwn ? own : (sources.find((s) => s !== own) ?? own);
  const set = (k: number, c: Condition) =>
    onChange({ ...group, conditions: group.conditions.map((x, j) => (j === k ? c : x)) });
  const remove = (k: number) => {
    const conditions = group.conditions.filter((_, j) => j !== k);
    onChange(conditions.length ? { ...group, conditions } : undefined);
  };
  const row = (c: Condition, k: number) => (
    <ConditionRow
      draft={draft}
      prefix={`${name}, condition ${k + 1}`}
      condition={c}
      sources={sources}
      self={self}
      onChange={(x) => set(k, x)}
      onRemove={
        keepOne && group.conditions.length === 1
          ? undefined
          : { label: `Remove condition ${k + 1} of ${name}`, run: () => remove(k) }
      }
    />
  );
  const [first, ...rest] = group.conditions;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-start gap-1.5">
        <span className="flex h-[30px] items-center pointer-coarse:h-11">
          <Keyword>{keyword}</Keyword>
        </span>
        {first ? row(first, 0) : null}
      </div>
      <div className="grid gap-1.5 pl-[50px]">
        {rest.length ? (
          <AndOr
            label={`${name}: how conditions combine`}
            value={group.match}
            onChange={(match) => onChange({ ...group, match })}
          />
        ) : null}
        {rest.map((c, j) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no ids and are replaced on every edit; the position (with what it looks at) keeps inputs and focus in place
          <div key={`${j}-${keyOf(c.left)}`}>{row(c, j + 1)}</div>
        ))}
        <AddLink
          label={`${name}: add condition`}
          disabled={!next || group.conditions.length >= L.conditionsPerGroup}
          onClick={() =>
            next &&
            onChange({ ...group, conditions: [...group.conditions, defaultCondition(next)] })
          }
        >
          Condition
        </AddLink>
      </div>
    </div>
  );
}

function ConditionRow({
  draft,
  prefix,
  condition: c,
  sources,
  self,
  onChange,
  onRemove,
}: {
  draft: FormDefinition;
  prefix: string;
  condition: Condition;
  sources: Source[];
  self?: string;
  onChange: (c: Condition) => void;
  onRemove?: { label: string; run: () => void };
}) {
  const key = keyOf(c.left);
  const source = sources.find((s) => s.key === key);
  const own = source && "answer" in c.left && c.left.answer === self;
  const ops = source ? opsFor(source.kind) : [c.op];
  const groups = ["Questions", "Hidden fields", "Variables"] as const;
  return (
    <div className="flex min-w-0 flex-1 items-start gap-1.5">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {own ? null : (
          <CompactSelect
            label={`${prefix}: look at`}
            value={key}
            className="max-w-[8.5rem]"
            invalid={!source}
            onChange={(k) => {
              const next = sources.find((s) => s.key === k);
              if (next) onChange(defaultCondition(next));
            }}
          >
            {source ? null : <option value={key}>{unavailableSource(draft, key)}</option>}
            {groups.map((g) => {
              const list = sources.filter((s) => s.group === g);
              return list.length ? (
                <optgroup key={g} label={g}>
                  {list.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.key === `answer:${self}`
                        ? `${s.label.split(" · ")[0]} · This question`
                        : s.label}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
          </CompactSelect>
        )}
        <CompactSelect
          label={`${prefix}: check`}
          value={c.op}
          onChange={(op) => {
            const next = op as ConditionOp;
            const keep = takesValue(next) && takesValue(c.op);
            onChange(keep ? { ...c, op: next } : { left: c.left, op: next });
          }}
        >
          {ops.map((op) => (
            <option key={op} value={op}>
              {OP_NAMES[op]}
            </option>
          ))}
        </CompactSelect>
        {takesValue(c.op) && source ? (
          <ValueInput
            label={`${prefix}: value`}
            source={source}
            condition={c}
            onChange={onChange}
          />
        ) : null}
      </div>
      {onRemove ? (
        <span className="flex h-[30px] items-center pointer-coarse:h-11">
          <RemoveButton label={onRemove.label} onClick={onRemove.run} />
        </span>
      ) : null}
    </div>
  );
}

function ValueInput({
  label,
  source,
  condition: c,
  onChange,
}: {
  label: string;
  source: Source;
  condition: Condition;
  onChange: (c: Condition) => void;
}) {
  const setValue = (value: Condition["value"]) => {
    const { value: _old, ...rest } = c;
    onChange(value === undefined ? rest : { ...rest, value });
  };
  if (source.kind === "number" || source.kind === "variable") {
    return (
      <CompactNumber
        label={label}
        value={typeof c.value === "number" ? c.value : undefined}
        onChange={setValue}
      />
    );
  }
  if (source.kind === "choice" || source.kind === "choices") {
    return (
      <OptionPicker
        label={label}
        options={source.options ?? []}
        value={Array.isArray(c.value) ? c.value : []}
        onChange={(v) => setValue(v.length ? v : undefined)}
      />
    );
  }
  return (
    <CompactText
      label={label}
      type={source.kind === "date" ? "date" : "text"}
      value={typeof c.value === "string" ? c.value : ""}
      maxLength={L.optionChars}
      onChange={(v) => setValue(v.trim() === "" ? undefined : v)}
    />
  );
}

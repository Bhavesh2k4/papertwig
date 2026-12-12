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
import { Button } from "@papertwig/ui/components/button";
import { Checkbox } from "@papertwig/ui/components/checkbox";
import { Label } from "@papertwig/ui/components/label";
import { PlusIcon, XIcon } from "lucide-react";
import { useId } from "react";
import { NumberField, SelectField } from "./controls";

type Kind = AnswerKind | "variable";
export type Source = {
  key: string;
  left: Condition["left"];
  group: "Questions" | "Hidden fields" | "Variables";
  label: string;
  kind: Kind;
  options?: { id: string; label: string }[];
};

export const OP_NAMES: Record<ConditionOp, string> = {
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
  any_of: "is any of",
  all_of: "has all of",
  none_of: "is none of",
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
    label: `${i + 1}. ${q.label}`,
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

/** Names what a condition looks at when it may not be used here (a later question, say). */
function unavailableSource(draft: FormDefinition, key: string): string {
  const [type, id = ""] = key.split(":");
  const i = draft.questions.findIndex((q) => q.id === id);
  const q = draft.questions[i];
  if (type === "answer" && q) return `${i + 1}. ${q.label} (not before this question)`;
  return `Missing (${id})`;
}

const opsFor = (kind: Kind) => (kind === "variable" ? VARIABLE_OPS : OPERATORS[kind]);

/** A new condition on `source` that passes the schema as it is. */
export function defaultCondition(source: Source): Condition {
  const op = opsFor(source.kind)[0] ?? "answered";
  return op === "answered" ? { left: source.left, op } : { left: source.left, op, value: 0 };
}

export function GroupEditor({
  draft,
  group,
  sources,
  onChange,
  onRemove,
  title,
}: {
  draft: FormDefinition;
  group: ConditionGroup;
  sources: Source[];
  onChange: (group: ConditionGroup) => void;
  onRemove: () => void;
  title: string;
}) {
  const set = (k: number, c: Condition) =>
    onChange({ ...group, conditions: group.conditions.map((x, j) => (j === k ? c : x)) });
  const first = sources[0];
  return (
    <div className="grid gap-3 rounded-xl bg-muted p-3">
      {group.conditions.length > 1 ? (
        <SelectField
          label={`${title}: how conditions combine`}
          value={group.match}
          onChange={(match) => onChange({ ...group, match: match === "any" ? "any" : "all" })}
        >
          <option value="all">All of these are true</option>
          <option value="any">Any of these is true</option>
        </SelectField>
      ) : null}
      <ol className="grid gap-3">
        {group.conditions.map((c, k) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no ids and are replaced on every edit; the position (with what it looks at) is the key that keeps inputs and focus in place
          <li key={`${k}-${keyOf(c.left)}`} className="grid gap-2 rounded-xl bg-card p-3">
            <ConditionRow
              draft={draft}
              n={k + 1}
              condition={c}
              sources={sources}
              onChange={(next) => set(k, next)}
            />
            <Button
              variant="ghost"
              size="xs"
              className="justify-self-start"
              onClick={() => {
                const conditions = group.conditions.filter((_, j) => j !== k);
                if (conditions.length === 0) onRemove();
                else onChange({ ...group, conditions });
              }}
            >
              <XIcon aria-hidden /> Remove condition {k + 1}
            </Button>
          </li>
        ))}
      </ol>
      <Button
        variant="outline"
        size="xs"
        className="justify-self-start"
        disabled={!first || group.conditions.length >= L.conditionsPerGroup}
        onClick={() =>
          first &&
          onChange({ ...group, conditions: [...group.conditions, defaultCondition(first)] })
        }
      >
        <PlusIcon aria-hidden /> Add condition
      </Button>
    </div>
  );
}

function ConditionRow({
  draft,
  n,
  condition: c,
  sources,
  onChange,
}: {
  draft: FormDefinition;
  n: number;
  condition: Condition;
  sources: Source[];
  onChange: (c: Condition) => void;
}) {
  const key = keyOf(c.left);
  const source = sources.find((s) => s.key === key);
  const groups = ["Questions", "Hidden fields", "Variables"] as const;
  const ops = source ? opsFor(source.kind) : [c.op];
  const needsValue = c.op !== "answered" && c.op !== "not_answered";
  return (
    <>
      <SelectField
        label={`Condition ${n}: look at`}
        value={key}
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
                  {s.label}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </SelectField>
      <SelectField
        label={`Condition ${n}: check`}
        value={c.op}
        onChange={(op) => {
          const next = op as ConditionOp;
          const keep = next !== "answered" && next !== "not_answered" && needsValue;
          onChange(keep ? { ...c, op: next } : { left: c.left, op: next });
        }}
      >
        {ops.map((op) => (
          <option key={op} value={op}>
            {OP_NAMES[op]}
          </option>
        ))}
      </SelectField>
      {needsValue && source ? (
        <ValueInput n={n} source={source} condition={c} onChange={onChange} />
      ) : null}
    </>
  );
}

function ValueInput({
  n,
  source,
  condition: c,
  onChange,
}: {
  n: number;
  source: Source;
  condition: Condition;
  onChange: (c: Condition) => void;
}) {
  const id = useId();
  const label = `Condition ${n}: value`;
  const setValue = (value: Condition["value"]) => {
    const { value: _old, ...rest } = c;
    onChange(value === undefined ? rest : { ...rest, value });
  };
  if (source.kind === "number" || source.kind === "variable") {
    return (
      <NumberField
        label={label}
        optional
        value={typeof c.value === "number" ? c.value : undefined}
        onChange={setValue}
      />
    );
  }
  if (source.kind === "choice" || source.kind === "choices") {
    const picked = Array.isArray(c.value) ? c.value : [];
    return (
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-semibold">{label}</legend>
        {(source.options ?? []).map((o) => (
          <Label key={o.id} className="flex items-center gap-2 font-normal">
            <Checkbox
              checked={picked.includes(o.id)}
              onCheckedChange={(on) => {
                const next = on ? [...picked, o.id] : picked.filter((x) => x !== o.id);
                setValue(next.length ? next : undefined);
              }}
            />
            {o.label}
          </Label>
        ))}
      </fieldset>
    );
  }
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type={source.kind === "date" ? "date" : "text"}
        value={typeof c.value === "string" ? c.value : ""}
        maxLength={L.optionChars}
        onChange={(e) => setValue(e.target.value.trim() === "" ? undefined : e.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 pointer-coarse:h-12 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 md:text-sm"
      />
    </div>
  );
}

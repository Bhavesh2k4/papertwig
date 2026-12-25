"use client";

import type { FormDefinition, Question, Rule, Target } from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import { canGoTo, type Logic, optionsOf, picksMany } from "@papertwig/core/form-logic-view";
import type { Reach } from "@papertwig/core/form-reach";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowUpIcon } from "lucide-react";
import { Conditions, isUnfinished, newCondition } from "./logic-conditions";
import { AddLink, CompactSelect, RemoveButton } from "./logic-controls";

// "After this question": "If … go to …, else if … go to …, else go to …", read top to bottom.
// Downward only (owner, 2026-12-25): a rule offers just the places it may go.

const small = "text-[0.8125rem] text-muted-foreground";
const alert = "text-[0.8125rem] text-destructive";
const word = "w-13 shrink-0 text-sm leading-9 pointer-coarse:leading-11";

/** Something is still to be picked: a condition's value, or where to go. */
export const isUnfinishedRule = (r: Rule) =>
  Boolean(r.when?.conditions.some(isUnfinished)) || (!r.jump && !r.set?.length);

const keyOf = (t: Target | undefined) =>
  !t ? "" : "ending" in t ? `e:${t.ending}` : `q:${t.question}`;
const targetOf = (k: string): Target | undefined =>
  k === "" ? undefined : k.startsWith("e:") ? { ending: k.slice(2) } : { question: k.slice(2) };

/** Under a rule that is not finished. */
export const Unfinished = () => (
  <p className={small}>Fill this in, or remove it, before you publish.</p>
);

/** Why nobody ever takes rule `r` of a question, or null when somebody may. */
export function neverWhy(reach: Reach, q: Question, r: number): string | null {
  const rule = q.rules?.[r];
  if (!rule || isUnfinishedRule(rule) || !reach.seen.has(q.id)) return null;
  const key = `${q.id}:${r}`;
  if (!reach.fits.has(key))
    return rule.when?.match === "all" && rule.when.conditions.length > 1
      ? "Never happens: these can't all be true together."
      : "Never happens: nobody can answer this.";
  return rule.jump && !reach.used.has(key)
    ? "Never happens: a rule above always comes first."
    : null;
}

export function After({
  draft,
  index,
  q,
  logic,
  change,
  about,
  never,
  elseUsed,
}: {
  draft: FormDefinition;
  index: number;
  q: Question;
  logic: Logic;
  change: (fn: (l: Logic) => Partial<Logic>) => void;
  /** What the server says about rule `n`. */
  about: (n: number) => string[];
  /** Why rule `n` never happens, if it never does. */
  never: (n: number) => string | null;
  elseUsed: boolean;
}) {
  const { gos } = logic;
  const anywhere =
    Boolean(draft.endings?.length) || draft.questions.some((_, to) => canGoTo(draft, index, to));
  const add = () => {
    const first = newCondition(draft, index);
    if (first)
      change((l) => ({ gos: [...l.gos, { when: { match: "all", conditions: [first] } }] }));
  };
  const several = gos.length > 0;
  const addRule = (
    <AddLink label={several ? "Add else if" : "Add a rule"} disabled={!anywhere} onClick={add}>
      {several ? "Else if" : "Add a rule"}
    </AddLink>
  );
  return (
    <div className="grid gap-2.5 p-4">
      <h3 className="text-sm font-semibold">After this question</h3>
      {gos.map((rule, n) => (
        <RuleCard
          // biome-ignore lint/suspicious/noArrayIndexKey: rules have no ids; every field in one follows its value
          key={n}
          draft={draft}
          index={index}
          rule={rule}
          n={n}
          taken={takenBy(gos, n, q)}
          problems={about(n)}
          never={never(n)}
          onChange={(next) => change((l) => ({ gos: l.gos.map((g, k) => (k === n ? next : g)) }))}
          onUp={() => change((l) => ({ gos: swap(l.gos, n) }))}
          onRemove={() => change((l) => ({ gos: l.gos.filter((_, k) => k !== n) }))}
        />
      ))}
      {several ? addRule : null}
      <div
        className={cn("flex min-w-0 items-center gap-2", several && "rounded-sm bg-background p-3")}
      >
        <span className={cn(word, several && "font-medium")}>{several ? "Else" : "Go to"}</span>
        {elseUsed ? (
          <GoSelect
            draft={draft}
            index={index}
            to={logic.other}
            label={several ? "Else: go to" : "Go to"}
            other
            onChange={(other) => change(() => ({ other }))}
          />
        ) : (
          <span className={small}>Not needed. Every answer has a rule.</span>
        )}
      </div>
      {several ? null : addRule}
      {anywhere ? null : (
        <p className={small}>Nothing comes after this. Add a question or an ending in Build.</p>
      )}
      {picksMany(q) && gos.length > 1 ? (
        <p className={small}>If they pick several, the first rule that fits wins.</p>
      ) : null}
      {draft.layout === "sections" && several ? (
        <p className={small}>With Pages, a rule goes to the start of a page.</p>
      ) : null}
    </div>
  );
}

/** "If … go to …": one rule. */
function RuleCard({
  draft,
  index,
  rule,
  n,
  taken,
  problems,
  never,
  onChange,
  onUp,
  onRemove,
}: {
  draft: FormDefinition;
  index: number;
  rule: Rule;
  n: number;
  taken: ReadonlySet<string> | undefined;
  problems: string[];
  never: string | null;
  onChange: (rule: Rule) => void;
  onUp: () => void;
  onRemove: () => void;
}) {
  const name = `Rule ${n + 1}`;
  return (
    <fieldset aria-label={name} className="grid min-w-0 gap-2 rounded-sm bg-background p-3">
      <div className="-mt-1 -mr-1 flex items-center">
        <span className="flex-1 text-sm font-medium">{n ? "Else if" : "If"}</span>
        {n ? (
          <RemoveButton
            label={`Move rule ${n + 1} up`}
            icon={<ArrowUpIcon aria-hidden />}
            onClick={onUp}
          />
        ) : null}
        <RemoveButton label={`Remove rule ${n + 1}`} onClick={onRemove} />
      </div>
      {rule.when ? (
        <Conditions
          draft={draft}
          index={index}
          group={rule.when}
          name={name}
          taken={taken}
          onChange={(when) => onChange({ ...rule, when })}
        />
      ) : null}
      <div className="flex min-w-0 items-center gap-2">
        <span className={word}>go to</span>
        <GoSelect
          draft={draft}
          index={index}
          to={rule.jump}
          label={`${name}: go to`}
          onChange={(jump) =>
            onChange({ ...(rule.when && { when: rule.when }), ...(jump && { jump }) })
          }
        />
      </div>
      {problems.map((m) => (
        <p key={m} role="alert" className={alert}>
          {m}
        </p>
      ))}
      {isUnfinishedRule(rule) ? (
        <Unfinished />
      ) : !problems.length && never ? (
        <p role="status" className={alert}>
          {never}
        </p>
      ) : null}
    </fieldset>
  );
}

const swap = <T,>(list: T[], n: number): T[] =>
  list.map((x, k) => (k === n - 1 ? list[n] : k === n ? list[n - 1] : x) ?? x);

/** The answers other rules have on their own; one more rule for them would never happen. */
function takenBy(gos: Rule[], n: number, q: Question): ReadonlySet<string> | undefined {
  if (!optionsOf(q).length || gos[n]?.when?.conditions.length !== 1) return undefined;
  return new Set(
    gos.flatMap((g, k) => {
      const [c, more] = g.when?.conditions ?? [];
      if (k === n || !c || more || c.op !== "any_of" || !Array.isArray(c.value)) return [];
      return "answer" in c.left && c.left.answer === q.id ? c.value : [];
    }),
  );
}

function GoSelect({
  draft,
  index,
  to,
  label,
  other = false,
  onChange,
}: {
  draft: FormDefinition;
  index: number;
  to: Target | undefined;
  label: string;
  /** The "else": empty means the next question. */
  other?: boolean;
  onChange: (to: Target | undefined) => void;
}) {
  const next = draft.questions[index + 1];
  const value = keyOf(to);
  const later = draft.questions
    .map((x, k) => ({ x, k }))
    .filter(({ k }) => canGoTo(draft, index, k));
  const endings = draft.endings ?? [];
  const known =
    value === "" ||
    later.some(({ x }) => value === `q:${x.id}`) ||
    endings.some((e) => value === `e:${e.id}`);
  const at = draft.questions.findIndex((x) => value === `q:${x.id}`);
  const lost = draft.questions[at];
  return (
    <CompactSelect
      label={label}
      value={value}
      invalid={!known}
      grow
      onChange={(k) => onChange(targetOf(k))}
    >
      <option value="" disabled={!other}>
        {!other ? "Choose where" : next ? "Next question" : "The end"}
      </option>
      {known ? null : (
        <option value={value}>{lost ? `${at + 1}. ${questionName(lost)}` : "Deleted"}</option>
      )}
      {later.length ? (
        <optgroup label="Questions">
          {later.map(({ x, k }) => (
            <option key={x.id} value={`q:${x.id}`}>
              {k + 1}. {questionName(x)}
            </option>
          ))}
        </optgroup>
      ) : null}
      {endings.length ? (
        <optgroup label="End the form">
          {endings.map((e) => (
            <option key={e.id} value={`e:${e.id}`}>
              {e.title || "Untitled"}
            </option>
          ))}
        </optgroup>
      ) : null}
    </CompactSelect>
  );
}

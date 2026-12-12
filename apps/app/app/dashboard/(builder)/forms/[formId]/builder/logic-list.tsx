"use client";

import type { Calc, FormDefinition, Question, Rule, Target } from "@papertwig/core";
import { replaceQuestion } from "@papertwig/core/form-edit";
import { calcPhrase, groupPhrase, type Phrase } from "@papertwig/core/form-logic-text";
import { jumpNeverUsed, ruleSlots, setFallback } from "@papertwig/core/form-logic-view";
import { cn } from "@papertwig/ui/lib/utils";
import type * as React from "react";
import { useEffect, useRef } from "react";
import type { Edit } from "./builder";
import { reveal } from "./logic-map";
import { hasLogic } from "./logic-nav";
import { RowMenu } from "./row-menu";
import { Warn } from "./rule-card";

// The form's logic as a table (owner's Logic mockups): each question with logic, then its
// rules in words ("is A friend told me", "Go to 5 · Anything else…", "Add 10 to score"),
// and a second table of variables and the rules that change them. "Edit" opens the rule
// in the Map view's panel; "Delete rule" removes it here.

type Row = {
  key: string;
  name: string;
  when: Phrase | null;
  jump?: Target | "next";
  warn?: string;
  also: Calc[];
  remove?: { label: string; run: () => void };
};

export function LogicList({
  draft,
  edit,
  selected,
  onEdit,
  header,
}: {
  draft: FormDefinition;
  edit: Edit;
  selected: string;
  /** Opens the question in the Map view, with its panel. */
  onEdit: (id: string) => void;
  header: React.ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => reveal(scroller.current, `[data-group="${CSS.escape(selected)}"]`), [selected]);

  const editQuestion = (id: string, fn: (q: Question) => Question) =>
    edit((d) => {
      const now = d.questions.find((x) => x.id === id);
      return now ? replaceQuestion(d, fn(now)) : d;
    });
  const editRules = (id: string, fn: (rules: Rule[]) => Rule[]) =>
    editQuestion(id, (q) => {
      const { rules: _old, ...rest } = q;
      const rules = fn(q.rules ?? []);
      return (rules.length ? { ...rest, rules } : rest) as Question;
    });
  const dropShowIf = (id: string) =>
    editQuestion(id, (q) => {
      const { showIf: _old, ...rest } = q;
      return rest as Question;
    });

  const groups = draft.questions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => hasLogic(q))
    .map(({ q, i }) => ({ q, i, rows: rowsOf(draft, q, i, editRules, dropShowIf) }));
  const vars = draft.variables ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2.5 px-4 py-2 xl:py-0">
        {header}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto px-4 pb-6">
        {groups.length === 0 ? (
          <div className="grid justify-items-start gap-2 rounded-xl border border-border bg-card p-5 text-[0.8125rem]">
            <p className="font-semibold">No logic yet</p>
            <p className="text-muted-foreground">
              Every visitor sees every question, in order. Pick a question in the Map to add a rule.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[640px] border-collapse text-[0.8125rem]">
              <caption className="sr-only">Rules, by question</caption>
              <thead>
                <tr>
                  {["Rule", "When", "Go to", "Also"].map((h) => (
                    <th key={h} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                  <th scope="col" className={cn(th, "w-11")}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map(({ q, i, rows }) => (
                  <Group key={q.id} q={q} i={i} rows={rows} draft={draft} onEdit={onEdit} />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {vars.length ? (
          <div className="mt-4 overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[480px] border-collapse text-[0.8125rem]">
              <caption className="sr-only">Variables</caption>
              <thead>
                <tr>
                  {["Variable", "Starts at", "Changed by"].map((h) => (
                    <th key={h} scope="col" className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vars.map((v) => (
                  <tr key={v.id}>
                    <td className={cn(td, "font-mono text-xs font-semibold")}>{v.id}</td>
                    <td className={td}>{v.initial}</td>
                    <td className={td}>
                      <span className="flex flex-wrap gap-1.5">
                        {changers(draft, v.id).map((c) => (
                          <Pill key={c.key} num={c.num} text={c.text} />
                        ))}
                        {changers(draft, v.id).length === 0 ? (
                          <span className="text-muted-foreground">Nothing yet</span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const th =
  "sticky top-0 border-b border-divider bg-sidebar/60 px-4 py-2.5 text-left text-xs font-medium text-subtle-foreground";
const td = "border-b border-divider px-4 py-2.5 align-middle";

function Group({
  q,
  i,
  rows,
  draft,
  onEdit,
}: {
  q: Question;
  i: number;
  rows: Row[];
  draft: FormDefinition;
  onEdit: (id: string) => void;
}) {
  return (
    <>
      <tr data-group={q.id}>
        <th
          scope="colgroup"
          colSpan={5}
          className={cn(td, "bg-background/60 pt-3.5 text-left font-semibold")}
        >
          {i + 1} · {q.label || "Untitled"}
        </th>
      </tr>
      {rows.map((row) => (
        <tr key={row.key}>
          <td className={cn(td, "w-[104px] whitespace-nowrap text-subtle-foreground")}>
            {row.name}
          </td>
          <td className={td}>{row.when ? <Words phrase={row.when} /> : "—"}</td>
          <td className={td}>
            <span className="flex flex-wrap items-center gap-1.5">
              {row.jump ? <Goes draft={draft} index={i} jump={row.jump} /> : "—"}
              {row.warn ? <Warn>{row.warn}</Warn> : null}
            </span>
          </td>
          <td className={cn(td, "text-muted-foreground")}>
            {row.also.length
              ? row.also.map((c, k) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: calculations have no ids; this list is read-only
                  <span key={k} className="block">
                    <Words phrase={calcPhrase(draft, c, q.id)} />
                  </span>
                ))
              : "—"}
          </td>
          <td className={cn(td, "w-11 py-1.5")}>
            <RowMenu
              always
              label={`${row.name} of question ${i + 1}: options`}
              items={[
                { label: "Edit", onClick: () => onEdit(q.id) },
                ...(row.remove
                  ? [{ label: row.remove.label, onClick: row.remove.run, destructive: true }]
                  : []),
              ]}
            />
          </td>
        </tr>
      ))}
    </>
  );
}

function rowsOf(
  draft: FormDefinition,
  q: Question,
  i: number,
  editRules: (id: string, fn: (rules: Rule[]) => Rule[]) => void,
  dropShowIf: (id: string) => void,
): Row[] {
  const rules = q.rules ?? [];
  const slots = ruleSlots(rules);
  const rows: Row[] = [];
  if (q.showIf)
    rows.push({
      key: "show",
      name: "Shown",
      when: groupPhrase(draft, q.showIf),
      also: [],
      remove: { label: "Always show", run: () => dropShowIf(q.id) },
    });
  slots.cards.forEach((r, k) => {
    const rule = rules[r];
    if (!rule) return;
    const at = rule.jump && "question" in rule.jump ? indexOf(draft, rule.jump.question) : -1;
    rows.push({
      key: `r${r}`,
      name: `Rule ${k + 1}`,
      when: rule.when ? groupPhrase(draft, rule.when, q.id) : null,
      jump: rule.jump ?? "next",
      ...(at >= 0 && at <= i
        ? { warn: "Backwards · ignored" }
        : jumpNeverUsed(rules, r)
          ? { warn: "Never jumps" }
          : {}),
      also: rule.set ?? [],
      remove: {
        label: "Delete rule",
        run: () => editRules(q.id, (rs) => rs.filter((_, j) => j !== r)),
      },
    });
  });
  const fallback = slots.fallback === null ? undefined : rules[slots.fallback];
  if (fallback?.jump) {
    rows.push({
      key: "other",
      name: "Other cases",
      when: null,
      jump: fallback.jump,
      also: fallback.set ?? [],
      // Its calculations stay, as "On answer".
      remove: {
        label: "Go to the next question",
        run: () => editRules(q.id, (rs) => setFallback(rs, null)),
      },
    });
  }
  const onAnswer = slots.onAnswer.flatMap((r) => rules[r]?.set ?? []);
  if (onAnswer.length) rows.push({ key: "answer", name: "On answer", when: null, also: onAnswer });
  return rows;
}

const indexOf = (draft: FormDefinition, id: string) =>
  draft.questions.findIndex((q) => q.id === id);

/** A phrase with the owner's values in bold. */
function Words({ phrase }: { phrase: Phrase }) {
  return (
    <>
      {phrase.map((p, k) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a phrase never move
        <span key={k}>
          {k > 0 ? " " : ""}
          {p.strong ? <b className="font-semibold text-foreground">{p.text}</b> : p.text}
        </span>
      ))}
    </>
  );
}

function Pill({ num, text }: { num: string; text: string }) {
  return (
    <span className="inline-flex h-6 max-w-[13rem] items-center gap-1.5 rounded-md bg-sidebar px-2 text-[0.78125rem] font-medium whitespace-nowrap">
      <b className="text-[0.6875rem] font-bold text-subtle-foreground">{num}</b>
      <span className="truncate">{text}</span>
    </span>
  );
}

function Goes({
  draft,
  index,
  jump,
}: {
  draft: FormDefinition;
  index: number;
  jump: Target | "next";
}) {
  if (jump === "next") {
    const next = draft.questions[index + 1];
    return next ? (
      <Pill num={String(index + 2)} text="Next question" />
    ) : (
      <Pill num="" text="End" />
    );
  }
  if ("ending" in jump) {
    const j = (draft.endings ?? []).findIndex((e) => e.id === jump.ending);
    const e = draft.endings?.[j];
    return e ? (
      <Pill num={`E${j + 1}`} text={e.title || "Untitled"} />
    ) : (
      <Pill num="?" text="Missing" />
    );
  }
  const at = indexOf(draft, jump.question);
  const q = draft.questions[at];
  return q ? (
    <Pill num={String(at + 1)} text={q.label || "Untitled"} />
  ) : (
    <Pill num="?" text="Missing" />
  );
}

/** The rules that change a variable: "3 Rule 2", "4 On answer". */
function changers(draft: FormDefinition, id: string) {
  return draft.questions.flatMap((q, i) => {
    const rules = q.rules ?? [];
    const slots = ruleSlots(rules);
    const touches = (r: number) => (rules[r]?.set ?? []).some((c) => c.var === id);
    const out: { key: string; num: string; text: string }[] = [];
    slots.cards.forEach((r, k) => {
      if (touches(r)) out.push({ key: `${q.id}:${r}`, num: String(i + 1), text: `Rule ${k + 1}` });
    });
    if (slots.fallback !== null && touches(slots.fallback))
      out.push({ key: `${q.id}:other`, num: String(i + 1), text: "Other cases" });
    if (slots.onAnswer.some(touches))
      out.push({ key: `${q.id}:answer`, num: String(i + 1), text: "On answer" });
    return out;
  });
}

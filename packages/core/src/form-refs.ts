// Finding, removing and renaming what form logic points at (builder, Phase 3 slice 4).
// No Zod import: the builder runs these in the browser.

import type { FormDefinition } from "./form.ts";
import type { Calc, Condition, ConditionGroup, Expr, Rule, Target } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";

/** Something logic can point at. Questions, hidden fields and variables share one id space. */
export type Ref =
  | { kind: "answer"; id: string }
  | { kind: "hidden"; id: string }
  | { kind: "var"; id: string }
  | { kind: "ending"; id: string };

type Leaf = Condition["left"];

/** How one pass changes logic. Returning null drops the calculation. */
type Pass = {
  condition: (c: Condition) => Condition;
  calc: (c: Calc) => Calc | null;
  jump: (t: Target) => Target | undefined;
  text: (s: string) => string;
  /** The same in the thank-you email, whose spaces around a run count. */
  email: (s: string) => string;
};

const RECALL_KIND = { answer: "q", hidden: "h", var: "v" } as const;

/**
 * Removes what cannot do without `ref`: calculations that change a variable, jumps (a rule left
 * with only its conditions stays, unfinished, so the owner sees it), and {{recall}} in text.
 * Checks of it and sums that read it stay, unfinished: without its check, a rule would fit more
 * people (`idsUsed`).
 */
export function stripRef(def: FormDefinition, ref: Ref): FormDefinition {
  const token = ref.kind === "ending" ? null : `{{${RECALL_KIND[ref.kind]}:${ref.id}}}`;
  const drop = (s: string) => (token === null ? s : s.split(token).join(""));
  return apply(def, {
    condition: (c) => c,
    calc: (c) => (ref.kind === "var" && c.var === ref.id ? null : c),
    jump: (t) => (targetIs(t, ref) ? undefined : t),
    text: (s) => (token === null ? s : drop(s).replace(/ {2,}/g, " ").trim()),
    email: drop,
  });
}

/** Points every use of a hidden field or variable at its new id. The caller renames the item. */
export function renameRef(
  def: FormDefinition,
  ref: Extract<Ref, { kind: "hidden" | "var" }>,
  to: string,
): FormDefinition {
  const leaf = (l: Leaf): Leaf => {
    if (ref.kind === "hidden" && "hidden" in l && l.hidden === ref.id) return { hidden: to };
    if (ref.kind === "var" && "var" in l && l.var === ref.id) return { var: to };
    return l;
  };
  const expr = (e: Expr): Expr => {
    if (typeof e === "number" || "answer" in e) return e;
    if ("var" in e) return ref.kind === "var" && e.var === ref.id ? { var: to } : e;
    return e.op === "round"
      ? { op: e.op, args: [expr(e.args[0])] }
      : { op: e.op, args: [expr(e.args[0]), expr(e.args[1])] };
  };
  const token = (id: string) => `{{${RECALL_KIND[ref.kind]}:${id}}}`;
  return apply(def, {
    condition: (c) => ({ ...c, left: leaf(c.left) }),
    calc: (c) => ({
      ...c,
      var: ref.kind === "var" && c.var === ref.id ? to : c.var,
      value: expr(c.value),
    }),
    jump: (t) => t,
    text: (s) => s.split(token(ref.id)).join(token(to)),
    email: (s) => s,
  });
}

/** Points every jump to `from` at `to` instead. */
export function retarget(def: FormDefinition, from: Target, to: Target): FormDefinition {
  const ref: Ref =
    "ending" in from ? { kind: "ending", id: from.ending } : { kind: "answer", id: from.question };
  return apply(def, {
    condition: (c) => c,
    calc: (c) => c,
    jump: (t) => (targetIs(t, ref) ? to : t),
    text: (s) => s,
    email: (s) => s,
  });
}

/**
 * Checks of question `id`'s answer stop naming the options `gone`. A check left with none
 * stays, unfinished, so the owner sees it; points for a deleted option go with it.
 */
export function dropOptions(
  def: FormDefinition,
  id: string,
  gone: ReadonlySet<string>,
): FormDefinition {
  const hit = (c: Condition) => "answer" in c.left && c.left.answer === id;
  const without = (g: ConditionGroup): ConditionGroup => ({
    ...g,
    conditions: g.conditions.map((c) => {
      if (!hit(c) || !Array.isArray(c.value)) return c;
      const value = c.value.filter((o) => !gone.has(o));
      const { value: _old, ...rest } = c;
      return value.length ? { ...rest, value } : rest;
    }),
  });
  const points = (r: Rule) =>
    !r.jump && r.when?.conditions.length === 1 && r.when.conditions.every(hit);
  return {
    ...def,
    questions: def.questions.map((q) => {
      const next = { ...q };
      if (q.showIf) next.showIf = without(q.showIf);
      if (q.rules)
        next.rules = q.rules.flatMap((r) => {
          if (!r.when) return [r];
          const when = without(r.when);
          const c = r.when.conditions[0];
          const lost = Array.isArray(c?.value) && when.conditions[0]?.value === undefined;
          return r.set?.length && points(r) && lost ? [] : [{ ...r, when }];
        });
      if (!next.rules?.length) delete next.rules;
      return next;
    }),
  };
}

/** The ids of the questions, hidden fields and variables checks and sums use, deleted ones too. */
export function idsUsed(def: FormDefinition): string[] {
  const inExpr = (e: Expr): string[] => {
    if (typeof e === "number") return [];
    return "op" in e ? e.args.flatMap(inExpr) : Object.values(e);
  };
  const inGroup = (g: ConditionGroup | undefined) =>
    (g?.conditions ?? []).flatMap((c) => Object.values(c.left));
  return def.questions.flatMap((q) => [
    ...inGroup(q.showIf),
    ...(q.rules ?? []).flatMap((r) => [
      ...inGroup(r.when),
      ...(r.set ?? []).flatMap((c) => inExpr(c.value)),
    ]),
  ]);
}

function targetIs(t: Target, ref: Ref): boolean {
  if (ref.kind === "answer") return "question" in t && t.question === ref.id;
  return ref.kind === "ending" && "ending" in t && t.ending === ref.id;
}

function apply(def: FormDefinition, pass: Pass): FormDefinition {
  const group = (g: ConditionGroup | undefined) =>
    g && { ...g, conditions: g.conditions.map(pass.condition) };
  const rule = (r: Rule): Rule | null => {
    const when = group(r.when);
    const set = r.set?.map(pass.calc).filter((c): c is Calc => c !== null);
    const jump = r.jump && pass.jump(r.jump);
    if (!set?.length && !jump && (r.set?.length || !when)) return null;
    return clean({ when, set: set?.length ? set : undefined, jump });
  };
  const text = (s: string | undefined) => (s === undefined ? s : pass.text(s));

  const questions = def.questions.map((q) => {
    const rules = q.rules?.map(rule).filter((r): r is Rule => r !== null);
    return clean({
      ...q,
      label: text(q.label) || "Untitled question",
      help: text(q.help) || undefined,
      showIf: group(q.showIf),
      rules: rules?.length ? rules : undefined,
    }) as Question;
  });
  const endings = def.endings?.map((e) =>
    clean({ ...e, title: text(e.title) || "Thank you!", body: text(e.body) || undefined }),
  );
  const welcome =
    def.welcome &&
    clean({
      ...def.welcome,
      title: text(def.welcome.title) || "Welcome",
      body: text(def.welcome.body) || undefined,
    });
  return clean({ ...def, welcome, questions, endings, settings: emailPass(def.settings, pass) });
}

/** The thank-you email's subject and body; a subject left empty goes back to the template's. */
function emailPass(settings: FormDefinition["settings"], pass: Pass): FormDefinition["settings"] {
  const t = settings?.thankYou;
  if (!t?.subject && !t?.body) return settings;
  const body = t.body?.map((l) =>
    l.map((r) => ({ ...r, text: pass.email(r.text) })).filter((r) => r.text !== ""),
  );
  const subject = t.subject && (pass.email(t.subject).trim() || undefined);
  return { ...settings, thankYou: clean({ ...t, subject, body }) };
}

/** Drops keys whose value is undefined, so the draft keeps the schema's optional shape. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

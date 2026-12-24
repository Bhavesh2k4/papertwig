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

/** How one pass changes logic. Returning null drops the item. */
type Pass = {
  condition: (c: Condition) => Condition | null;
  calc: (c: Calc) => Calc | null;
  jump: (t: Target) => Target | undefined;
  text: (s: string) => string;
  /** The same in the thank-you email, whose spaces around a run count. */
  email: (s: string) => string;
};

const RECALL_KIND = { answer: "q", hidden: "h", var: "v" } as const;

/**
 * Removes every use of `ref`: conditions on it (a group left empty goes, and a rule whose
 * condition went is dropped rather than made unconditional), calculations of or with it,
 * jumps to it, and {{recall}} of it in text.
 */
export function stripRef(def: FormDefinition, ref: Ref): FormDefinition {
  const token = ref.kind === "ending" ? null : `{{${RECALL_KIND[ref.kind]}:${ref.id}}}`;
  const drop = (s: string) => (token === null ? s : s.split(token).join(""));
  return apply(def, {
    condition: (c) => (leafIs(c.left, ref) ? null : c),
    calc: (c) => ((ref.kind === "var" && c.var === ref.id) || exprUses(c.value, ref) ? null : c),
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

export function exprUses(e: Expr, ref: Ref): boolean {
  if (typeof e === "number") return false;
  if ("answer" in e) return ref.kind === "answer" && e.answer === ref.id;
  if ("var" in e) return ref.kind === "var" && e.var === ref.id;
  return e.args.some((a) => exprUses(a, ref));
}

function leafIs(left: Leaf, ref: Ref): boolean {
  if (ref.kind === "answer") return "answer" in left && left.answer === ref.id;
  if (ref.kind === "hidden") return "hidden" in left && left.hidden === ref.id;
  if (ref.kind === "var") return "var" in left && left.var === ref.id;
  return false;
}

function targetIs(t: Target, ref: Ref): boolean {
  if (ref.kind === "answer") return "question" in t && t.question === ref.id;
  return ref.kind === "ending" && "ending" in t && t.ending === ref.id;
}

function apply(def: FormDefinition, pass: Pass): FormDefinition {
  const group = (g: ConditionGroup | undefined): ConditionGroup | undefined | null => {
    if (!g) return undefined;
    const conditions = g.conditions.map(pass.condition).filter((c): c is Condition => c !== null);
    return conditions.length === 0 ? null : { ...g, conditions };
  };
  const rule = (r: Rule): Rule | null => {
    const when = group(r.when);
    if (when === null) return null;
    const set = r.set?.map(pass.calc).filter((c): c is Calc => c !== null);
    const jump = r.jump && pass.jump(r.jump);
    if ((set?.length ?? 0) === 0 && !jump) return null;
    return clean({ when, set: set?.length ? set : undefined, jump });
  };
  const text = (s: string | undefined) => (s === undefined ? s : pass.text(s));

  const questions = def.questions.map((q) => {
    const rules = q.rules?.map(rule).filter((r): r is Rule => r !== null);
    return clean({
      ...q,
      label: text(q.label) || "Untitled question",
      help: text(q.help) || undefined,
      showIf: group(q.showIf) ?? undefined,
      rules: rules?.length ? rules : undefined,
    }) as Question;
  });
  const endings = def.endings?.map((e) =>
    clean({ ...e, title: text(e.title) || "Thank you!", body: text(e.body) || undefined }),
  );
  return clean({ ...def, questions, endings, settings: emailPass(def.settings, pass) });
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

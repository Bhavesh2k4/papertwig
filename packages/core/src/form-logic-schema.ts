// Zod schemas for form logic, and the checks that need the whole form: references point
// to things that exist, jumps go forward, conditions and recall look back, operators fit
// the answer, and sections group their questions together. form.ts runs checkLogic.

import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import { choicesOf } from "./form-format.ts";
import {
  type AnswerKind,
  BINARY_OPS,
  CALC_OPS,
  type Calc,
  CONDITION_OPS,
  type Condition,
  type ConditionGroup,
  type Expr,
  kindOf,
  OPERATORS,
  type Ref,
  type Rule,
  VARIABLE_OPS,
} from "./form-logic.ts";
import type { Question } from "./form-questions.ts";
import { isRecallable, recallRefs } from "./form-recall.ts";
import { isSafeId, FORM_LIMITS as L, OTHER_ID } from "./form-rules.ts";

// Ids that refer to something else; checkLogic confirms it exists.
const RefId = z.string().refine(isSafeId, "Pick something this form has.");

const SafeNumber = z
  .number()
  .refine((n) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER, "Number too large.");

const Leaf = z.union([
  SafeNumber,
  z.strictObject({ answer: RefId }),
  z.strictObject({ var: RefId }),
]);

// Built level by level rather than with z.lazy, so input nested deeper than the cap is
// refused by shape and never recursed into.
function exprAt(levels: number): z.ZodType<Expr> {
  if (levels <= 1) return Leaf;
  const inner = exprAt(levels - 1);
  return z.union([
    Leaf,
    z.strictObject({ op: z.enum(BINARY_OPS), args: z.tuple([inner, inner]) }),
    z.strictObject({ op: z.literal("round"), args: z.tuple([inner]) }),
  ]);
}
export const Expression = exprAt(L.expressionDepth);

const LogicRef: z.ZodType<Ref> = z.union([
  z.strictObject({ answer: RefId }),
  z.strictObject({ hidden: RefId }),
  z.strictObject({ var: RefId }),
]);

export const ConditionSchema: z.ZodType<Condition> = z.strictObject({
  left: LogicRef,
  op: z.enum(CONDITION_OPS),
  value: z
    .union([
      z.string().trim().min(1).max(L.optionChars),
      SafeNumber,
      z
        .array(z.union([RefId, z.literal(OTHER_ID)]))
        .min(1)
        .max(L.dropdownOptions),
    ])
    .optional(),
});

export const ConditionGroupSchema: z.ZodType<ConditionGroup> = z.strictObject({
  match: z.enum(["all", "any"]),
  conditions: z
    .array(ConditionSchema)
    .min(1, "Add a condition.")
    .max(L.conditionsPerGroup, `Use ${L.conditionsPerGroup} conditions or fewer.`),
});

const CalcSchema: z.ZodType<Calc> = z.strictObject({
  var: RefId,
  op: z.enum(CALC_OPS),
  value: Expression,
});

// A rule that does nothing yet may be saved in a draft; checkLogic refuses it.
export const RuleSchema: z.ZodType<Rule> = z.strictObject({
  when: ConditionGroupSchema.optional(),
  set: z
    .array(CalcSchema)
    .max(L.calculationsPerRule, `Use ${L.calculationsPerRule} calculations or fewer.`)
    .optional(),
  jump: z
    .union([z.strictObject({ question: RefId }), z.strictObject({ ending: RefId })])
    .optional(),
});

type Path = (string | number)[];

/** Cross-checks of a definition's logic. Each question may only look at earlier ones. */
export function checkLogic(def: FormDefinition, ctx: z.RefinementCtx): void {
  const issue = (message: string, path: Path) => ctx.addIssue({ code: "custom", message, path });
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const hidden = new Set((def.hiddenFields ?? []).map((h) => h.id));
  const vars = new Set((def.variables ?? []).map((v) => v.id));
  const endings = new Set((def.endings ?? []).map((e) => e.id));

  // `last` is the last question index a reference may use.
  const question = (id: string, last: number, path: Path): Question | undefined => {
    const i = index.get(id);
    if (i === undefined) issue("Pick a question this form has.", path);
    else if (i > last) issue("Logic can only use earlier questions.", path);
    else return def.questions[i];
    return undefined;
  };

  const condition = (c: Condition, last: number, path: Path) => {
    let kind: AnswerKind | "variable" | undefined;
    let q: Question | undefined;
    if ("answer" in c.left) {
      q = question(c.left.answer, last, [...path, "left"]);
      kind = q && kindOf(q);
    } else if ("hidden" in c.left) {
      if (hidden.has(c.left.hidden)) kind = "text";
      else issue("Pick a hidden field this form has.", [...path, "left"]);
    } else if (vars.has(c.left.var)) kind = "variable";
    else issue("Pick a variable this form has.", [...path, "left"]);
    if (!kind) return;
    const ops = kind === "variable" ? VARIABLE_OPS : OPERATORS[kind];
    if (!ops.includes(c.op)) return issue("This check does not fit this answer.", [...path, "op"]);
    const why = valueProblem(c, kind, q);
    if (why) issue(why, [...path, "value"]);
  };

  const group = (g: ConditionGroup, last: number, path: Path) => {
    g.conditions.forEach((c, k) => {
      condition(c, last, [...path, "conditions", k]);
    });
  };

  const expression = (e: Expr, last: number, path: Path) => {
    let nodes = 0;
    const visit = (x: Expr) => {
      nodes++;
      if (typeof x === "number") return;
      if ("answer" in x) {
        const q = question(x.answer, last, path);
        if (q && kindOf(q) !== "number") issue("Only number answers can be used in sums.", path);
      } else if ("var" in x) {
        if (!vars.has(x.var)) issue("Pick a variable this form has.", path);
      } else x.args.forEach(visit);
    };
    visit(e);
    if (nodes > L.expressionNodes) issue("This calculation is too long.", path);
  };

  const text = (value: string | undefined, last: number, allowVars: boolean, path: Path) => {
    for (const ref of recallRefs(value ?? "")) {
      if (ref.kind === "q") {
        const q = question(ref.id, last, path);
        if (q && !isRecallable(q)) issue("This answer cannot be shown in text.", path);
      } else if (ref.kind === "h") {
        if (!hidden.has(ref.id)) issue("Pick a hidden field this form has.", path);
      } else if (!allowVars) issue("Variables can only be shown on endings.", path);
      else if (!vars.has(ref.id)) issue("Pick a variable this form has.", path);
    }
  };

  def.questions.forEach((q, i) => {
    const at: Path = ["questions", i];
    text(q.label, i - 1, false, [...at, "label"]);
    text(q.help, i - 1, false, [...at, "help"]);
    if (q.showIf) group(q.showIf, i - 1, [...at, "showIf"]);
    q.rules?.forEach((rule, r) => {
      const rp: Path = [...at, "rules", r];
      if (!rule.set?.length && !rule.jump) issue("Choose where this rule goes.", rp);
      if (rule.when) group(rule.when, i, [...rp, "when"]);
      rule.set?.forEach((calc, k) => {
        if (!vars.has(calc.var)) issue("Pick a variable this form has.", [...rp, "set", k, "var"]);
        expression(calc.value, i, [...rp, "set", k, "value"]);
      });
      if (rule.jump) jump(def, rule.jump, i, endings, index, (m) => issue(m, [...rp, "jump"]));
    });
  });
  // Before every question, so only what the link carries can be recalled.
  text(def.welcome?.title, -1, false, ["welcome", "title"]);
  text(def.welcome?.body, -1, false, ["welcome", "body"]);
  def.endings?.forEach((e, k) => {
    const last = def.questions.length - 1;
    text(e.title, last, true, ["endings", k, "title"]);
    text(e.body, last, true, ["endings", k, "body"]);
  });
  checkSections(def, issue);
}

function valueProblem(
  c: Condition,
  kind: AnswerKind | "variable",
  q: Question | undefined,
): string | undefined {
  const v = c.value;
  if (c.op === "answered" || c.op === "not_answered") {
    return v === undefined ? undefined : "This check takes no value.";
  }
  if (kind === "text") return typeof v === "string" ? undefined : "Enter some text.";
  if (kind === "number" || kind === "variable") {
    return typeof v === "number" ? undefined : "Enter a number.";
  }
  if (kind === "date") {
    return typeof v === "string" && z.iso.date().safeParse(v).success
      ? undefined
      : "Pick a real date.";
  }
  // choice or choices: option ids of this question.
  if (!Array.isArray(v)) return "Pick at least one option.";
  const options = new Set(q ? choicesOf(q).map((o) => o.id) : []);
  if (!v.every((id) => options.has(id))) return "Pick options this question has.";
  if (new Set(v).size !== v.length) return "Pick each option once.";
  return undefined;
}

function jump(
  def: FormDefinition,
  target: NonNullable<Rule["jump"]>,
  from: number,
  endings: ReadonlySet<string>,
  index: ReadonlyMap<string, number>,
  issue: (message: string) => void,
) {
  if ("ending" in target) {
    if (!endings.has(target.ending)) issue("Pick an ending this form has.");
    return;
  }
  const to = index.get(target.question);
  if (to === undefined) return issue("Pick a question this form has.");
  if (to <= from) return issue("A rule can only go to a later question.");
  if (def.layout === "sections" && def.questions[to - 1]?.section === def.questions[to]?.section) {
    issue("With Pages, a rule can only go to the first question of a page.");
  }
}

/** Sections layout: every question is in a section, and each section's questions sit together in section order. */
function checkSections(def: FormDefinition, issue: (message: string, path: Path) => void) {
  const sections = def.sections ?? [];
  if (def.layout !== "sections") {
    if (sections.length > 0) issue("Pages are only used in the Pages layout.", ["sections"]);
    def.questions.forEach((q, i) => {
      if (q.section !== undefined) {
        issue("Pages are only used in the Pages layout.", ["questions", i, "section"]);
      }
    });
    return;
  }
  const order = new Map(sections.map((s, k) => [s.id, k]));
  let previous = 0;
  def.questions.forEach((q, i) => {
    const k = q.section === undefined ? undefined : order.get(q.section);
    const path = ["questions", i, "section"];
    if (k === undefined) issue("Put this question on a page.", path);
    else if (k < previous) issue("Keep each page's questions together.", path);
    else previous = k;
  });
}

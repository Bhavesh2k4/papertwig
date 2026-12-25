// Which questions, endings and rules anybody can get to, for the Logic tab (Phase 10,
// 2026-12-25). No Zod import. It walks the form as walk() does, but with every answer at once:
// one sample answer for each way the form's checks can tell answers apart.
//
// What cannot be known here (what a visitor types, a value in the link, a sum with too many
// outcomes) is "maybe", and a maybe follows both ways. So it can miss a dead end, but it never
// calls a question unreachable that somebody could reach.

import type { FormDefinition } from "./form.ts";
import {
  type Calc,
  type Condition,
  type ConditionGroup,
  calculate,
  checkValue,
  type Expr,
  evaluate,
  kindOf,
  type Target,
} from "./form-logic.ts";
import { groupLabel } from "./form-logic-text.ts";
import { optionsOf, picksMany } from "./form-logic-view.ts";
import type { Question } from "./form-questions.ts";

export type Reach = {
  /** Questions (by id) and endings (by endKey) somebody gets to. */
  seen: Set<string>;
  /** Rules whose jump somebody takes: `${question}:${rule}`, or `${question}:else`. */
  used: Set<string>;
  /** Rules somebody's answers fit, even if a rule above comes first: `${question}:${rule}`. */
  fits: Set<string>;
};

/** Endings have ids of their own, so one may be the same as a question's. */
export const endKey = (id: string) => `e:${id}`;

/** True, false, or null for "maybe". */
type Maybe = boolean | null;
/** An answer. VAGUE is one whose content is not known; `rough` stands for others near it. */
type Sample = { value: unknown; rough?: boolean };
const VAGUE = Symbol("some answer");

/** All that can still matter at a question, whatever way led there. */
type State = {
  /** Results of later checks on earlier answers. */
  facts: Maybe[];
  /** Earlier number answers that later sums use. */
  numbers: (number | null)[];
  vars: (number | null)[];
};

/** Above this many answers times states at one question, its states become one. */
const MOST = 4_000;

const all = (list: Maybe[]): Maybe =>
  list.includes(false) ? false : list.includes(null) ? null : true;
const any = (list: Maybe[]): Maybe =>
  list.includes(true) ? true : list.includes(null) ? null : false;

export function reach(def: FormDefinition): Reach {
  const seen = new Set<string>();
  const used = new Set<string>();
  const fits = new Set<string>();
  const plan = planOf(def);
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const queue = def.questions.map(() => new Map<string, State>());
  const send = (to: number, s: State) => {
    const there = queue[to];
    if (!there) {
      if (!def.endings?.[0]) seen.add(END);
      else seen.add(endKey(def.endings[0].id));
      return;
    }
    const next = plan.forget(s, to);
    there.set(JSON.stringify(next), next);
  };
  send(0, plan.start);

  def.questions.forEach((q, i) => {
    const samples = samplesOf(q, plan.checksOf(q.id), plan.inSums(q.id));
    let states = [...(queue[i]?.values() ?? [])];
    queue[i]?.clear();
    if (states.length * samples.length > MOST) states = [states.reduce(join)];
    for (const before of states) {
      const shown = q.showIf ? plan.group(q.showIf, before, i) : true;
      if (shown !== true) {
        used.add(`${q.id}:skip`);
        send(i + 1, before);
      }
      if (shown === false) continue;
      seen.add(q.id);
      for (const sample of samples) {
        const s = plan.answer(before, q.id, sample);
        const targets: (Target | null)[] = [];
        let decided = false;
        (q.rules ?? []).forEach((rule, r) => {
          const holds = rule.when ? plan.group(rule.when, s, i, sample) : true;
          if (holds === false) return;
          fits.add(`${q.id}:${r}`);
          if (rule.set) s.vars = plan.apply(rule.set, s, i, sample, holds === null);
          if (decided || !rule.jump) return;
          used.add(`${q.id}:${r}`);
          targets.push(rule.jump);
          decided = holds === true;
        });
        if (!decided) {
          used.add(`${q.id}:else`);
          targets.push(null);
        }
        for (const t of targets) {
          if (t && "ending" in t) seen.add(endKey(t.ending));
          else send(Math.max(i + 1, (t && index.get(t.question)) ?? 0), s);
        }
      }
    }
  });
  return { seen, used, fits };
}

/** One state that allows everything either of two allows. */
function join(a: State, b: State): State {
  const each = <T>(x: T[], y: T[]) => x.map((v, k) => (v === y[k] ? v : null));
  return {
    facts: each(a.facts, b.facts),
    numbers: each(a.numbers, b.numbers),
    vars: each(a.vars, b.vars),
  };
}

const sameCheck = (c: Condition) => JSON.stringify([c.left, c.op, c.value]);

function answersIn(e: Expr): string[] {
  if (typeof e === "number" || "var" in e) return [];
  return "answer" in e ? [e.answer] : e.args.flatMap(answersIn);
}
function varsIn(e: Expr): string[] {
  if (typeof e === "number" || "answer" in e) return [];
  return "var" in e ? [e.var] : e.args.flatMap(varsIn);
}

/** Works out what each place in the form looks at, so the rest can be forgotten. */
function planOf(def: FormDefinition) {
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const vars = (def.variables ?? []).map((v) => v.id);
  const checks = def.questions.flatMap((q, i) => [
    ...(q.showIf?.conditions ?? []).map((c) => ({ c, i })),
    ...(q.rules ?? []).flatMap((r) => (r.when?.conditions ?? []).map((c) => ({ c, i }))),
  ]);
  const calcs = def.questions.flatMap((q, i) =>
    (q.rules ?? []).flatMap((r) => (r.set ?? []).map((c) => ({ c, i }))),
  );
  // The last question that looks at each variable. One only sums use matters as long as the
  // variable they change does; one nothing checks is not followed at all.
  const varUntil = new Map<string, number>();
  const extend = (v: string, i: number) => {
    if (i <= (varUntil.get(v) ?? -1)) return false;
    varUntil.set(v, i);
    return true;
  };
  for (const { c, i } of checks) if ("var" in c.left) extend(c.left.var, i);
  for (let again = true; again; ) {
    again = false;
    for (const { c, i } of calcs)
      if (varUntil.has(c.var)) for (const v of varsIn(c.value)) if (extend(v, i)) again = true;
  }
  const facts = new Map<string, { c: Condition; id: string; until: number }>();
  for (const { c, i } of checks)
    if ("answer" in c.left && (index.get(c.left.answer) ?? i) < i) {
      const key = sameCheck(c);
      facts.set(key, { c, id: c.left.answer, until: Math.max(i, facts.get(key)?.until ?? 0) });
    }
  const factList = [...facts.values()];
  const factAt = new Map([...facts.keys()].map((k, n) => [k, n]));
  const numberUntil = new Map<string, number>();
  const summed = new Set<string>();
  for (const { c, i } of calcs)
    if (varUntil.has(c.var))
      for (const id of answersIn(c.value)) {
        summed.add(id);
        if ((index.get(id) ?? i) < i) numberUntil.set(id, Math.max(i, numberUntil.get(id) ?? 0));
      }
  const numbers = [...numberUntil.keys()];

  const test = (c: Condition, sample: Sample | null): Maybe => {
    if (!sample) return checkValue(c, undefined);
    if (c.op === "answered") return true;
    if (c.op === "not_answered") return false;
    return sample.value === VAGUE ? null : checkValue(c, sample.value);
  };
  /** No value in the link passes every check on it: "source is a" and "source is b". */
  const clash = (g: ConditionGroup): boolean => {
    return [...new Set(g.conditions.map((c) => JSON.stringify(c.left)))].some((left) => {
      const checks = g.conditions.filter((c) => JSON.stringify(c.left) === left);
      if (checks.some((c) => "answer" in c.left)) return false;
      const values =
        "var" in (checks[0]?.left ?? {}) ? near(checks) : [null, ...textSamples(checks)];
      return !values.some((v) => checks.every((c) => test(c, v) !== false));
    });
  };
  const numberOf = (sample: Sample | null): number | null => {
    if (!sample) return 0;
    if (sample.rough) return null;
    return typeof sample.value === "number" ? sample.value : 0;
  };
  /** One check at question `i`, whose own answer is `own`. */
  const check = (c: Condition, s: State, i: number, own?: Sample | null): Maybe => {
    if ("hidden" in c.left) return null;
    if ("var" in c.left) {
      // A deleted variable: the rule is still to be fixed, so it may come out either way.
      const v = s.vars[vars.indexOf(c.left.var)] ?? null;
      return v === null ? null : checkValue(c, v);
    }
    if (own !== undefined && c.left.answer === def.questions[i]?.id) return test(c, own);
    // A deleted question: the rule is still to be fixed, so it may come out either way.
    if (!index.has(c.left.answer)) return null;
    const at = factAt.get(sameCheck(c));
    return at === undefined ? test(c, null) : (s.facts[at] ?? null);
  };

  return {
    start: {
      facts: factList.map((f) => test(f.c, null)),
      numbers: numbers.map(() => 0),
      vars: (def.variables ?? []).map((v) => v.initial),
    } as State,
    checksOf: (id: string) =>
      checks.flatMap(({ c }) => ("answer" in c.left && c.left.answer === id ? [c] : [])),
    inSums: (id: string) => summed.has(id),
    /** Drops what no question from `i` on looks at, so ways that differ only in that meet. */
    forget: (s: State, i: number): State => ({
      facts: s.facts.map((f, n) => ((factList[n]?.until ?? -1) >= i ? f : false)),
      numbers: s.numbers.map((v, n) => ((numberUntil.get(numbers[n] ?? "") ?? -1) >= i ? v : 0)),
      vars: s.vars.map((v, n) => ((varUntil.get(vars[n] ?? "") ?? -1) >= i ? v : 0)),
    }),
    /** The state after question `id` got this answer (null: left empty). */
    answer: (s: State, id: string, sample: Sample | null): State => ({
      facts: s.facts.map((f, n) => {
        const fact = factList[n];
        return fact?.id === id ? test(fact.c, sample) : f;
      }),
      numbers: s.numbers.map((v, n) => (numbers[n] === id ? numberOf(sample) : v)),
      vars: s.vars,
    }),
    group: (g: ConditionGroup, s: State, i: number, own?: Sample | null): Maybe => {
      const out = (g.match === "all" ? all : any)(g.conditions.map((c) => check(c, s, i, own)));
      return out === null && g.match === "all" && clash(g) ? false : out;
    },
    /** Variables after a rule's calculations; `maybe` when the rule may not have matched. */
    apply: (set: Calc[], s: State, i: number, own: Sample | null, maybe: boolean) => {
      const now = [...s.vars];
      const self = def.questions[i]?.id;
      const answer = (id: string) =>
        id === self
          ? numberOf(own)
          : numbers.includes(id)
            ? s.numbers[numbers.indexOf(id)]
            : index.has(id)
              ? 0
              : null;
      for (const c of set) {
        const at = vars.indexOf(c.var);
        if (at < 0 || !varUntil.has(c.var)) continue;
        const read = answersIn(c.value).map((id) => [id, answer(id)] as const);
        const known = varsIn(c.value).map((v) => [v, now[vars.indexOf(v)] ?? null] as const);
        const old = now[at] ?? null;
        const unknown =
          (c.op !== "set" && old === null) || [...read, ...known].some(([, n]) => n === null);
        now[at] = unknown
          ? null
          : calculate(
              c.op,
              old ?? 0,
              evaluate(c.value, {
                answers: new Map(read),
                vars: new Map(known.map(([v, n]) => [v, n ?? 0])),
              }),
            );
      }
      return maybe ? now.map((v, k) => (v === s.vars[k] ? v : null)) : now;
    },
  };
}

/** One answer for each way `checks` can come out; null is no answer. */
function samplesOf(q: Question, checks: Condition[], summed: boolean): (Sample | null)[] {
  const none = q.required ? [] : [null];
  const kind = kindOf(q);
  if (kind === "choice" || kind === "choices") return [...none, ...pickSamples(q, checks)];
  if (kind === "number") return [...none, ...numberSamples(q, checks, summed)];
  if (kind === "date") return [...none, ...dateSamples(q, checks)];
  return [...none, ...(kind === "text" ? textSamples(checks) : [{ value: VAGUE }])];
}

/** The numbers checks compare with, one between each two, and one past either end. */
function near(checks: Condition[]): Sample[] {
  const marks = checks.flatMap((c) => (typeof c.value === "number" ? [c.value] : []));
  marks.sort((a, b) => a - b);
  const all = marks.flatMap((n, k) => [n, k ? (n + (marks[k - 1] ?? n)) / 2 : n - 1, n + 1]);
  return all.length ? all.map((value) => ({ value })) : [{ value: VAGUE }];
}

/** Every text a check names, and every mix of the words checks look for, with none as well. */
function textSamples(checks: Condition[]): Sample[] {
  const named = (...ops: Condition["op"][]) => [
    ...new Set(
      checks.flatMap((c) =>
        ops.includes(c.op) && typeof c.value === "string" ? [c.value.trim().toLowerCase()] : [],
      ),
    ),
  ];
  const exact = named("equals", "not_equals").map((value) => ({ value }));
  const words = named("contains", "not_contains");
  if (words.length > 6) return [...exact, { value: VAGUE }];
  // A mark nobody types keeps the words apart, so two never make a third.
  const mixes = Array.from({ length: 2 ** words.length }, (_, mix) => ({
    value: ["", ...words.filter((_, k) => mix & (1 << k)), ""].join("\u0001"),
  }));
  return [...exact, ...mixes];
}

/** Every mix of the options a check names; the others count as one. */
function pickSamples(q: Question, checks: Condition[]): Sample[] {
  const ids = optionsOf(q).map((o) => o.id);
  const named = new Set(checks.flatMap((c) => (Array.isArray(c.value) ? c.value : [])));
  const told = ids.filter((id) => named.has(id));
  const rest = ids.filter((id) => !named.has(id));
  if (!picksMany(q)) return [...told, ...rest.slice(0, 1)].map((id) => ({ value: id }));
  if (told.length > 10) return [{ value: VAGUE }];
  const least = ("minPicks" in q && q.minPicks) || 1;
  const most = ("maxPicks" in q && q.maxPicks) || ids.length;
  const out: Sample[] = [];
  for (let mix = 0; mix < 2 ** told.length; mix++) {
    const picked = told.filter((_, k) => mix & (1 << k));
    const fill = rest.slice(0, Math.max(0, least - picked.length));
    const count = picked.length + fill.length;
    if (count >= least && count <= most) out.push({ value: [...picked, ...fill] });
  }
  return out;
}

type Numeric = { min?: number | undefined; max?: number | undefined; step: number; from: number };
function rangeOf(q: Question): Numeric {
  switch (q.type) {
    case "rating":
      return { min: 1, max: q.scale, step: 1, from: 0 };
    case "opinion_scale":
      return { min: q.start, max: q.end, step: 1, from: 0 };
    case "nps":
      return { min: 0, max: 10, step: 1, from: 0 };
    case "slider":
      return { min: q.min, max: q.max, step: q.step, from: q.min };
    case "number":
      return { min: q.min, max: q.max, step: q.integer ? 1 : 0, from: 0 };
    default:
      return { step: 0, from: 0 };
  }
}

function numberSamples(q: Question, checks: Condition[], summed: boolean): Sample[] {
  const { min, max, step, from } = rangeOf(q);
  if (step > 0 && min !== undefined && max !== undefined && (max - min) / step <= 100) {
    const first = Math.ceil((min - from) / step - 1e-9);
    const last = Math.floor((max - from) / step + 1e-9);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, k) => ({
      value: Number((from + (first + k) * step).toFixed(10)),
    }));
  }
  // The numbers checks compare with, and one on each side of them.
  const marks = [
    ...new Set(checks.flatMap((c) => (typeof c.value === "number" ? [c.value] : []))),
  ].sort((a, b) => a - b);
  const near = marks.flatMap((n, k) => {
    if (step === 0) return [n, k ? (n + (marks[k - 1] ?? n)) / 2 : n - 1, n + 1];
    const at = (n - from) / step;
    return [Math.floor(at) - 1, Math.floor(at), Math.ceil(at), Math.ceil(at) + 1].map((s) =>
      Number((from + s * step).toFixed(10)),
    );
  });
  // Past the last mark but still in range.
  if (step === 0 && marks.length) {
    if (max !== undefined) near.push((max + (marks.findLast((n) => n < max) ?? max)) / 2);
    if (min !== undefined) near.push((min + (marks.find((n) => n > min) ?? min)) / 2);
  }
  const fits = [...near, min, max].filter(
    (n): n is number =>
      n !== undefined && (min === undefined || n >= min) && (max === undefined || n <= max),
  );
  const list = fits.length ? [...new Set(fits)] : [0];
  return list.map((value) => (summed ? { value, rough: true } : { value }));
}

function dateSamples(q: Question, checks: Condition[]): Sample[] {
  const { min, max } = q.type === "date" ? q : {};
  const days = checks.flatMap((c) => {
    const t = typeof c.value === "string" ? Date.parse(c.value) : Number.NaN;
    if (Number.isNaN(t)) return [];
    return [-1, 0, 1].map((by) => new Date(t + by * 86_400_000).toISOString().slice(0, 10));
  });
  const fits = [...new Set([...days, min, max])].filter(
    (d): d is string => d !== undefined && (!min || d >= min) && (!max || d <= max),
  );
  return (fits.length ? fits : ["2026-01-01"]).map((value) => ({ value }));
}

/* Lines ------------------------------------------------------------------------------ */

/** Where a form without endings ends. */
export const END = "e:";
/** `from` is a question's id; `to` is one too, or an ending's endKey, or END. */
export type Line = { from: string; to: string; label: string; used: boolean };

/** Where each question's answers lead. Rules that go to the same place share a line. */
export function linesOf(def: FormDefinition, r: Reach): Line[] {
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const end = def.endings?.[0] ? endKey(def.endings[0].id) : END;
  return def.questions.flatMap((q, i) => {
    const next = def.questions[i + 1]?.id ?? end;
    const out = new Map<string, Line>();
    const add = (to: string, label: string, used: boolean) => {
      const at = out.get(to);
      if (!at) out.set(to, { from: q.id, to, label, used });
      else {
        at.label = [at.label, label].filter(Boolean).join(" / ");
        at.used ||= used;
      }
    };
    const rules = q.rules ?? [];
    const jumps = rules.filter((x) => x.jump).length;
    let always = false;
    rules.forEach(({ when, jump }, n) => {
      if (!jump || always) return;
      const at = "ending" in jump ? undefined : (index.get(jump.question) ?? -1);
      const to = "ending" in jump ? endKey(jump.ending) : jump.question;
      const label = when ? groupLabel(def, when, q.id) : jumps > 1 ? "Else" : "";
      if (at === undefined || at > i) add(to, label, r.used.has(`${q.id}:${n}`));
      // A target that is not further on is ignored: people go to the next question.
      else add(next, label, r.used.has(`${q.id}:${n}`));
      always = !when;
    });
    const rest = r.used.has(`${q.id}:else`);
    if (!always && (rest || !jumps || !r.seen.has(q.id))) add(next, jumps ? "Else" : "", rest);
    if (q.showIf) add(next, "Not asked", r.used.has(`${q.id}:skip`));
    const lines = [...out.values()];
    // Every answer goes the same way: nothing to tell apart.
    return lines.length === 1 ? lines.map((l) => ({ ...l, label: "" })) : lines;
  });
}

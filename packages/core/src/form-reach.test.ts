import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import type { FormDefinition } from "./form.ts";
import { answerProblem } from "./form-check.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { type Condition, type Expr, type Rule, type Target, walk } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";
import { END, endKey, linesOf, type Reach, reach } from "./form-reach.ts";

const q = (id: string, extra: object = {}) =>
  ({ id, type: "short_text", label: id, required: true, ...extra }) as Question;
const options = (n: number) =>
  Array.from({ length: n }, (_, k) => ({ id: `o${k}`, label: `Option ${k}` }));
const many = (id: string, n = 3, extra: object = {}) =>
  q(id, { type: "multiple_choice", options: options(n), ...extra });
const picks = (id: string, ...value: string[]): Condition => ({
  left: { answer: id },
  op: "any_of",
  value,
});
const when = (...conditions: Condition[]): Rule["when"] => ({ match: "all", conditions });
const to = (question: string): Target => ({ question });
const add = (value: Expr) => [{ var: "score", op: "add" as const, value }];
const form = (questions: Question[], extra: object = {}) =>
  ({
    layout: "steps",
    variables: [{ id: "score", initial: 0 }],
    questions,
    endings: [
      { id: "e1", title: "Bye" },
      { id: "e2", title: "Two" },
    ],
    ...extra,
  }) as FormDefinition;

/** What a set of answers that passes every check visits. */
function visited(def: FormDefinition, answers: Record<string, unknown>, hidden = {}) {
  const w = walk(def, answers, hidden);
  const asked = def.questions.filter((x) => w.path.includes(x.id));
  if (asked.some((x) => answerProblem(x, answers[x.id]) !== null)) return null;
  return [...w.path, w.ending === null ? END : endKey(w.ending)];
}

/**
 * The same form with a mark on every rule: a variable no check looks at, set when it runs.
 * So walk() says which rules fired.
 */
function marked(def: FormDefinition): FormDefinition {
  const mark = (id: string, r: number) => `fired:${id}:${r}`;
  return {
    ...def,
    variables: [
      ...(def.variables ?? []),
      ...def.questions.flatMap((x) =>
        (x.rules ?? []).map((_, r) => ({ id: mark(x.id, r), initial: 0 })),
      ),
    ],
    questions: def.questions.map((x) => ({
      ...x,
      ...(x.rules && {
        rules: x.rules.map((rule, r) => ({
          ...rule,
          set: [...(rule.set ?? []), { var: mark(x.id, r), op: "set" as const, value: 1 }],
        })),
      }),
    })),
  };
}
/** The rules that ran, as reach names them: "q1:0". */
const fired = (def: FormDefinition, answers: Record<string, unknown>, hidden = {}) =>
  Object.entries(walk(def, answers, hidden).variables).flatMap(([id, v]) =>
    id.startsWith("fired:") && v === 1 ? [id.slice("fired:".length)] : [],
  );

/** Steps of `path` no used line on the map shows. Lines may pass questions that are skipped. */
function offTheMap(def: FormDefinition, r: Reach, path: string[]): string[] {
  const lines = linesOf(def, r).filter((l) => l.used);
  const leads = (from: string, goal: string): boolean => {
    const at = new Set([from]);
    // A set takes in what is added while it is read, so this follows every line once.
    for (const id of at)
      for (const l of lines) if (l.from === id && (id === from || !path.includes(id))) at.add(l.to);
    return at.has(goal);
  };
  return path.slice(1).flatMap((id, k) => {
    const from = path[k] ?? "";
    return leads(from, id) ? [] : [`${from}>${id}`];
  });
}

describe("reach", () => {
  it("never calls a question or a rule dead that somebody gets to (generated forms)", () => {
    const filled = logicForm.chain((def) =>
      fc.tuple(fc.constant(def), fc.array(answersFor(def), { maxLength: 5 }), hiddenValues),
    );
    let checked = 0;
    fc.assert(
      fc.property(filled, ([def, list, hidden]) => {
        const r = reach(def);
        const withMarks = marked(def);
        for (const answers of list) {
          const ids = visited(def, answers, hidden);
          if (!ids) continue;
          checked++;
          expect(ids.filter((id) => !r.seen.has(id))).toEqual([]);
          expect(fired(withMarks, answers, hidden).filter((x) => !r.fits.has(x))).toEqual([]);
          expect(offTheMap(def, r, ids)).toEqual([]);
        }
      }),
      { numRuns: 300 },
    );
    expect(checked).toBeGreaterThan(100);
  }, 30_000);

  it("finds exactly what trying every answer finds", () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const n = 4;
    let dead = 0;
    let never = 0;
    for (let f = 0; f < 600; f++) {
      const target = (i: number): Target =>
        i + 1 >= n || rnd(4) === 0
          ? { ending: rnd(2) ? "e1" : "e2" }
          : to(`q${i + 1 + rnd(n - i - 1)}`);
      const kinds = Array.from({ length: n }, () => rnd(4));
      const check = (i: number): Condition => {
        const at = rnd(3) ? i : rnd(i + 1);
        const left = { answer: `q${at}` };
        if (rnd(4) === 0) {
          const op = (["gte", "lte", "equals"] as const)[rnd(3)] ?? "gte";
          return { left: { var: "score" }, op, value: rnd(6) * 5 };
        }
        if (rnd(7) === 0) return { left, op: rnd(2) ? "answered" : "not_answered" };
        if (kinds[at] === 1) {
          const op = (["gte", "lt", "not_equals"] as const)[rnd(3)] ?? "gte";
          return { left, op, value: rnd(7) };
        }
        if (kinds[at] === 2) {
          const op = (["contains", "not_contains", "equals", "not_equals"] as const)[rnd(4)];
          const has = op === "contains" || op === "not_contains";
          return { left, op: op ?? "contains", value: ["a", "b", "ab"][rnd(has ? 3 : 2)] ?? "a" };
        }
        const value = ["o0", "o1", "o2"].filter(() => rnd(2)).slice(0, 2);
        const op = (["any_of", "none_of", "any_of"] as const)[rnd(3)] ?? "any_of";
        return { left, op, value: value.length ? value : ["o1"] };
      };
      const group = (i: number): Rule["when"] => ({
        match: rnd(2) ? "all" : "any",
        conditions: Array.from({ length: 1 + rnd(2) }, () => check(i)),
      });
      const questions = Array.from({ length: n }, (_, i) => {
        const required = rnd(3) > 0;
        const id = `q${i}`;
        const shape = [
          { type: "multiple_choice", options: options(3), ...(rnd(2) ? { maxPicks: 1 } : {}) },
          { type: "rating", scale: 5 },
          { type: "short_text" },
          { type: "single_choice", options: options(3) },
        ][kinds[i] ?? 0];
        const rules = Array.from({ length: rnd(4) }, (): Rule => {
          const set = rnd(3)
            ? add(5)
            : [{ var: "score", op: "multiply" as const, value: { answer: id } }];
          return {
            when: group(i),
            ...(rnd(3) === 0 ? { set } : { jump: target(i) }),
          };
        });
        if (rnd(3) === 0) rules.push({ jump: target(i) });
        const showIf = i > 0 && rnd(5) === 0 ? { showIf: group(i - 1) } : {};
        return q(id, { ...shape, required, rules, ...showIf });
      });
      const def = form(questions);
      const withMarks = marked(def);
      const real = new Set<string>();
      const ran = new Set<string>();
      const paths = new Map<string, string[]>();
      const texts = ["x", "a", "b", "xa", "xb", "b a", "ab"];
      const answersTo = (k: number): unknown[] => {
        const mixes = [["o0"], ["o1"], ["o2"], ["o0", "o1"], ["o0", "o2"], ["o1", "o2"]];
        const some = [[...mixes, ["o0", "o1", "o2"]], [1, 2, 3, 4, 5], texts, ["o0", "o1", "o2"]];
        return [undefined, ...(some[kinds[k] ?? 0] ?? [])];
      };
      const go = (k: number, a: Record<string, unknown>) => {
        if (k === n) {
          const path = visited(def, a);
          if (!path) return;
          for (const id of path) real.add(id);
          for (const id of fired(withMarks, a)) ran.add(id);
          paths.set(path.join(), path);
          return;
        }
        for (const v of answersTo(k)) go(k + 1, v === undefined ? a : { ...a, [`q${k}`]: v });
      };
      go(0, {});
      const r = reach(def);
      expect([...r.seen].sort()).toEqual([...real].sort());
      // "Never happens" is said of the rules no answer sets off, and of no others.
      expect([...r.fits].sort()).toEqual([...ran].sort());
      expect([...paths.values()].flatMap((path) => offTheMap(def, r, path))).toEqual([]);
      dead += n + 2 - real.size;
      never += questions.reduce((sum, x) => sum + (x.rules?.length ?? 0), 0) - ran.size;
    }
    expect(dead).toBeGreaterThan(200);
    expect(never).toBeGreaterThan(200);
  }, 60_000);

  it("remembers an earlier answer, so both branches can be asked", () => {
    const def = form([
      many("a", 3, {
        rules: [
          { when: when(picks("a", "o0")), jump: to("web") },
          { when: when(picks("a", "o1")), jump: to("logo") },
          { jump: to("z") },
        ],
      }),
      q("web", { rules: [{ when: when(picks("a", "o1")), jump: to("logo") }, { jump: to("z") }] }),
      q("logo"),
      q("z"),
    ]);
    expect(walk(def, { a: ["o0", "o1"] }).path).toEqual(["a", "web", "logo", "z"]);
    expect(walk(def, { a: ["o0"] }).path).toEqual(["a", "web", "z"]);
    const r = reach(def);
    expect(r.used.has("web:0")).toBe(true);
    // With one pick only, nobody at "web" can have picked the logo as well.
    const single = { ...def, questions: def.questions.map((x) => ({ ...x })) } as FormDefinition;
    Object.assign(single.questions[0] ?? {}, { maxPicks: 1 });
    expect(reach(single).used.has("web:0")).toBe(false);
  });

  it("follows prices, and says maybe when a sum could be anything", () => {
    const buy = (value: number) =>
      form([
        q("n", {
          type: "number",
          integer: true,
          min: 1,
          max: 5,
          rules: [{ set: add({ op: "multiply", args: [{ answer: "n" }, 20] }) }],
        }),
        q("end", {
          rules: [
            { when: when({ left: { var: "score" }, op: "gte", value }), jump: { ending: "e2" } },
          ],
        }),
      ]);
    expect(reach(buy(100)).seen.has("e:e2")).toBe(true);
    expect(reach(buy(101)).seen.has("e:e2")).toBe(false);
    const open = buy(101);
    Object.assign(open.questions[0] ?? {}, { min: undefined, max: undefined });
    expect(reach(open).seen.has("e:e2")).toBe(true);
  });

  it("tells rules whose conditions cannot all be true from possible ones", () => {
    const text = (op: Condition["op"], value?: string, hidden?: boolean): Condition => ({
      left: hidden ? { hidden: "src" } : { answer: "a" },
      op,
      ...(value === undefined ? {} : { value }),
    });
    const fits = (...conditions: Condition[]) =>
      reach(
        form(
          [
            q("a", { required: false, rules: [{ when: when(...conditions), jump: to("c") }] }),
            q("b"),
            q("c"),
          ],
          { hiddenFields: [{ id: "src" }] },
        ),
      ).fits.has("a:0");
    expect(fits(text("contains", "test"), text("contains", "no"))).toBe(true);
    expect(fits(text("contains", "test"), text("not_answered"))).toBe(false);
    expect(fits(text("equals", "yes"), text("equals", "no"))).toBe(false);
    expect(fits(text("contains", "test"), text("not_contains", "Test"))).toBe(false);
    expect(fits(text("contains", "testing"), text("not_contains", "test"))).toBe(false);
    expect(fits(text("equals", "a test"), text("contains", "test"))).toBe(true);
    expect(fits(text("equals", "a", true), text("equals", "b", true))).toBe(false);
    expect(fits(text("contains", "a", true), text("contains", "b", true))).toBe(true);
  });

  const number = { type: "number", integer: false };
  const whole = { type: "number", integer: true };
  const date = { type: "date" };
  const pickOne = { type: "single_choice", options: options(3) };
  const pickMany = { type: "multiple_choice", options: options(3) };
  type Check = [Condition["op"], Condition["value"]?];
  it.each<[string, object, Check[], boolean]>([
    [
      "over 10 and under 5",
      number,
      [
        ["gt", 10],
        ["lt", 5],
      ],
      false,
    ],
    [
      "over 5 and under 10",
      number,
      [
        ["gt", 5],
        ["lt", 10],
      ],
      true,
    ],
    [
      "at least 5 and at most 5",
      number,
      [
        ["gte", 5],
        ["lte", 5],
      ],
      true,
    ],
    [
      "over 5 and at most 5",
      number,
      [
        ["gt", 5],
        ["lte", 5],
      ],
      false,
    ],
    [
      "over 5 and under 6",
      number,
      [
        ["gt", 5],
        ["lt", 6],
      ],
      true,
    ],
    [
      "over 5 and under 6, whole",
      whole,
      [
        ["gt", 5],
        ["lt", 6],
      ],
      false,
    ],
    [
      "is 5 and is not 5",
      number,
      [
        ["equals", 5],
        ["not_equals", 5],
      ],
      false,
    ],
    ["over the largest answer", { ...number, max: 10 }, [["gt", 10]], false],
    ["6 stars of 5", { type: "rating", scale: 5 }, [["gte", 6]], false],
    [
      "after May and before March",
      date,
      [
        ["gt", "2026-05-01"],
        ["lt", "2026-03-01"],
      ],
      false,
    ],
    [
      "from and until one day",
      date,
      [
        ["gte", "2026-05-01"],
        ["lte", "2026-05-01"],
      ],
      true,
    ],
    [
      "two answers when one is picked",
      pickOne,
      [
        ["any_of", ["o0"]],
        ["any_of", ["o1"]],
      ],
      false,
    ],
    [
      "two answers when many are",
      pickMany,
      [
        ["any_of", ["o0"]],
        ["any_of", ["o1"]],
      ],
      true,
    ],
    [
      "with and without an answer",
      pickMany,
      [
        ["all_of", ["o0"]],
        ["none_of", ["o0"]],
      ],
      false,
    ],
    ["two of at most one", { ...pickMany, maxPicks: 1 }, [["all_of", ["o0", "o1"]]], false],
    ["empty and answered", number, [["not_answered"], ["answered"]], false],
    ["empty, but required", { ...number, required: true }, [["not_answered"]], false],
  ])("%s", (_name, extra, checks, possible) => {
    const conditions = checks.map(
      ([op, value]): Condition => ({
        left: { answer: "a" },
        op,
        ...(value === undefined ? {} : { value }),
      }),
    );
    const rules = [{ when: when(...conditions), jump: to("c") }];
    const r = reach(form([q("a", { required: false, ...extra, rules }), q("b"), q("c")]));
    expect(r.fits.has("a:0")).toBe(possible);
  });

  it("finds checks of a score that cannot all be true, even when the score is unknown", () => {
    const score = (op: Condition["op"], value: number): Condition => ({
      left: { var: "score" },
      op,
      value,
    });
    const fits = (...conditions: Condition[]) =>
      reach(
        form([
          // Any number at all, so the score can be anything.
          q("n", { type: "number", integer: false, rules: [{ set: add({ answer: "n" }) }] }),
          q("a", { rules: [{ when: when(...conditions), jump: to("c") }] }),
          q("b"),
          q("c"),
        ]),
      ).fits.has("a:0");
    expect(fits(score("gt", 10), score("lt", 5))).toBe(false);
    expect(fits(score("equals", 1), score("equals", 2))).toBe(false);
    expect(fits(score("gte", 5), score("lte", 5))).toBe(true);
    expect(fits(score("gt", 5), score("lt", 6))).toBe(true);
  });

  it.each<[string, Condition]>([
    ["question", picks("deleted", "o0")],
    ["variable", { left: { var: "deleted" }, op: "gte", value: 10 }],
    ["hidden field", { left: { hidden: "deleted" }, op: "equals", value: "ads" }],
  ])("does not guess about a deleted %s: the rule is to be fixed", (_what, check) => {
    const gone = when(check);
    const def = form([
      q("a", { rules: [{ when: gone, jump: { ending: "e2" } }] }),
      q("b", { showIf: gone }),
    ]);
    const r = reach(def);
    expect([r.fits.has("a:0"), r.seen.has("b"), r.seen.has("e:e2")]).toEqual([true, true, true]);
  });

  it("tells a rule that fits from one that decides", () => {
    const rule = { when: when({ left: { answer: "a" }, op: "answered" }), jump: to("c") };
    const r = reach(form([q("a", { rules: [rule, rule] }), q("b"), q("c")]));
    expect([r.fits.has("a:1"), r.used.has("a:1")]).toEqual([true, false]);
  });

  it("stays quick on long forms with a score", () => {
    const points = (k: number) => [
      { when: when(picks(`q${k}`, "o0")), set: add(1) },
      { when: when(picks(`q${k}`, "o1")), set: add(2 ** (k % 30)) },
    ];
    const list = Array.from({ length: 100 }, (_, k) => many(`q${k}`, 12, { rules: points(k) }));
    const last = q("last", {
      rules: [
        { when: when({ left: { var: "score" }, op: "gte", value: 50 }), jump: { ending: "e2" } },
      ],
    });
    const start = performance.now();
    expect(reach(form([...list, last])).seen.size).toBe(103);
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("linesOf", () => {
  const lines = (def: FormDefinition) =>
    linesOf(def, reach(def)).map((l) => `${l.from}>${l.to} ${l.label}${l.used ? "" : " (never)"}`);

  it("draws a line per place, naming the answers that lead there", () => {
    const def = form([
      many("a", 3, {
        maxPicks: 1,
        rules: [
          { when: when(picks("a", "o0")), jump: to("c") },
          { when: when(picks("a", "o1")), jump: to("c") },
        ],
      }),
      q("b"),
      q("c", { rules: [{ jump: { ending: "e2" } }] }),
    ]);
    expect(lines(def)).toEqual(["a>c Option 0 / Option 1", "a>b Else", "b>c ", "c>e:e2 "]);
  });

  it("shows rules that never happen, and ends a form without endings", () => {
    const def = form(
      [
        q("a", {
          rules: [{ when: when({ left: { answer: "a" }, op: "not_answered" }), jump: to("c") }],
        }),
        q("b"),
        q("c"),
      ],
      { endings: undefined },
    );
    expect(lines(def)).toEqual(["a>c Left empty (never)", "a>b Else", "b>c ", "c>e: "]);
  });
});

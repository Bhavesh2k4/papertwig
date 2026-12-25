import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { answersFor } from "./form.arbitraries.ts";
import { FormDefinition } from "./form.ts";
import { hiddenValues, logicForm } from "./form-logic.arbitraries.ts";
import { type Condition, type Expr, evaluate, walk } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";
import { hiddenFromLink, recall } from "./form-recall.ts";
import { FORM_LIMITS as L } from "./form-rules.ts";

const q = (id: string, extra: Partial<Question> & { type: Question["type"] } & object) =>
  ({ id, label: `Question ${id}`, required: false, ...extra }) as Question;
const choice = (id: string, extra: Partial<Question> = {}) =>
  q(id, {
    type: "single_choice",
    options: [
      { id: "yes", label: "Yes" },
      { id: "no", label: "No" },
    ],
    ...extra,
  } as Partial<Question> & { type: "single_choice" });
const num = (id: string, extra: Partial<Question> = {}) =>
  q(id, { type: "number", integer: false, ...extra } as Partial<Question> & { type: "number" });
const text = (id: string, extra: Partial<Question> = {}) =>
  q(id, { type: "short_text", ...extra } as Partial<Question> & { type: "short_text" });

const parse = (def: unknown) => FormDefinition.parse(def);
const is = (answer: string, op: Condition["op"], value?: Condition["value"]) => ({
  match: "all" as const,
  conditions: [{ left: { answer }, op, ...(value === undefined ? {} : { value }) }],
});

describe("walk: generated forms", () => {
  it("accepts every generated logic form", () => {
    fc.assert(
      fc.property(logicForm, (def) => {
        expect(FormDefinition.safeParse(def).error).toBeUndefined();
      }),
    );
  });

  const walked = logicForm.chain((def) =>
    fc.tuple(fc.constant(def), answersFor(def), hiddenValues),
  );

  it("always ends, moves only forward and reaches a real ending", () => {
    fc.assert(
      fc.property(walked, ([def, answers, hidden]) => {
        const w = walk(def, answers, hidden);
        const order = w.path.map((id) => def.questions.findIndex((x) => x.id === id));
        expect(order.every((k, n) => k >= 0 && (n === 0 || k > (order[n - 1] ?? -1)))).toBe(true);
        expect(w.ending === null || def.endings?.some((e) => e.id === w.ending)).toBe(true);
        expect(Object.keys(w.answers).every((id) => w.path.includes(id))).toBe(true);
        for (const v of Object.values(w.variables)) expect(Number.isFinite(v)).toBe(true);
      }),
    );
  });

  it("gives the server's path to a client that answers one question at a time", () => {
    fc.assert(
      fc.property(walked, ([def, all, hidden]) => {
        // The steps renderer: walk with what it has, show the next path question, repeat.
        const held: Record<string, unknown> = {};
        const seen: string[] = [];
        for (;;) {
          const path = walk(def, held, hidden).path;
          // What the visitor already passed never changes as they answer more.
          expect(path.slice(0, seen.length)).toEqual(seen);
          const next = path[seen.length];
          if (next === undefined) break;
          seen.push(next);
          if (Object.hasOwn(all, next)) held[next] = all[next];
        }
        expect(walk(def, held, hidden).path).toEqual(seen);
        // Answers the client holds for questions it never showed change nothing.
        expect(walk(def, all, hidden).path).toEqual(seen);
        expect(walk(def, all, hidden).variables).toEqual(walk(def, held, hidden).variables);
      }),
    );
  });
});

describe("walk: rules", () => {
  it("returns every question and the first ending when there is no logic", () => {
    const def = parse({
      layout: "single",
      questions: [text("a"), text("b")],
      endings: [
        { id: "one", title: "Thanks" },
        { id: "two", title: "Other" },
      ],
    });
    expect(walk(def, {})).toMatchObject({ path: ["a", "b"], ending: "one" });
    expect(walk(parse({ layout: "steps", questions: [] }), {}).ending).toBeNull();
  });

  it("shows a question only when its conditions hold", () => {
    const def = parse({
      layout: "single",
      questions: [
        choice("pet"),
        text("name", { showIf: is("pet", "any_of", ["yes"]) }),
        text("why", {
          showIf: {
            match: "any",
            conditions: [
              { left: { answer: "pet" }, op: "none_of", value: ["yes"] },
              { left: { answer: "name" }, op: "contains", value: "REX" },
            ],
          },
        }),
      ],
    });
    expect(walk(def, {}).path).toEqual(["pet"]);
    expect(walk(def, { pet: "yes" }).path).toEqual(["pet", "name"]);
    expect(walk(def, { pet: "yes", name: "T-rex" }).path).toEqual(["pet", "name", "why"]);
    expect(walk(def, { pet: "no", name: "rex" }).path).toEqual(["pet", "why"]);
  });

  it("skips to a later question or ends, and the first matching jump wins", () => {
    const def = parse({
      layout: "steps",
      questions: [
        choice("a", {
          rules: [
            { when: is("a", "any_of", ["no"]), jump: { ending: "bye" } },
            { when: is("a", "answered"), jump: { question: "d" } },
            { jump: { question: "c" } },
          ],
        }),
        text("b"),
        text("c"),
        text("d"),
      ],
      endings: [
        { id: "thanks", title: "Thanks" },
        { id: "bye", title: "Bye" },
      ],
    });
    expect(walk(def, {})).toMatchObject({ path: ["a", "c", "d"], ending: "thanks" });
    expect(walk(def, { a: "yes" })).toMatchObject({ path: ["a", "d"], ending: "thanks" });
    expect(walk(def, { a: "no" })).toMatchObject({ path: ["a"], ending: "bye" });
  });

  it("does not run a hidden question's rules or use its answer", () => {
    const def = parse({
      layout: "single",
      variables: [{ id: "score", initial: 0 }],
      questions: [
        choice("a"),
        num("b", {
          showIf: is("a", "any_of", ["yes"]),
          rules: [{ set: [{ var: "score", op: "add", value: 10 }], jump: { question: "d" } }],
        }),
        text("c"),
        text("d", { showIf: is("b", "answered") }),
      ],
    });
    expect(walk(def, { a: "no", b: 5 })).toMatchObject({
      path: ["a", "c"],
      variables: { score: 0 },
      answers: { a: "no" },
    });
    expect(walk(def, { a: "yes", b: 5 })).toMatchObject({
      path: ["a", "b", "d"],
      variables: { score: 10 },
    });
  });

  it("scores a quiz and picks the ending by score", () => {
    const def = parse({
      layout: "steps",
      variables: [{ id: "score", initial: 0 }],
      questions: [
        choice("q1", {
          rules: [
            { when: is("q1", "any_of", ["yes"]), set: [{ var: "score", op: "add", value: 1 }] },
          ],
        }),
        num("q2", {
          rules: [
            // score + q2 * 2, from the builder's menus (owner, option A)
            {
              set: [
                {
                  var: "score",
                  op: "set",
                  value: {
                    op: "add",
                    args: [{ var: "score" }, { op: "multiply", args: [{ answer: "q2" }, 2] }],
                  },
                },
              ],
            },
            {
              when: { match: "all", conditions: [{ left: { var: "score" }, op: "gte", value: 5 }] },
              jump: { ending: "pass" },
            },
            { jump: { ending: "fail" } },
          ],
        }),
      ],
      endings: [
        { id: "fail", title: "You scored {{v:score}}" },
        { id: "pass", title: "Well done, {{v:score}} points" },
      ],
    });
    const passed = walk(def, { q1: "yes", q2: 2 });
    expect(passed).toMatchObject({ variables: { score: 5 }, ending: "pass" });
    expect(recall(def.endings?.[1]?.title ?? "", def, passed)).toBe("Well done, 5 points");
    expect(walk(def, { q1: "no", q2: 2 })).toMatchObject({
      variables: { score: 4 },
      ending: "fail",
    });
    expect(walk(def, { q1: "yes" })).toMatchObject({ variables: { score: 1 }, ending: "fail" });
  });
});

describe("conditions", () => {
  const one = (question: Question, c: Condition, answer: unknown, hidden = {}) => {
    const def = parse({
      layout: "single",
      hiddenFields: [{ id: "src" }],
      variables: [{ id: "v", initial: 3 }],
      questions: [question, text("after", { showIf: { match: "all", conditions: [c] } })],
    });
    return walk(def, { [question.id]: answer }, hidden).path.includes("after");
  };

  it("are false on a missing answer, except not_answered", () => {
    expect(one(text("a"), { left: { answer: "a" }, op: "not_equals", value: "x" }, undefined)).toBe(
      false,
    );
    expect(one(choice("a"), { left: { answer: "a" }, op: "none_of", value: ["yes"] }, "")).toBe(
      false,
    );
    expect(one(text("a"), { left: { answer: "a" }, op: "not_answered" }, "  ")).toBe(true);
    expect(one(text("a"), { left: { hidden: "src" }, op: "answered" }, "x")).toBe(false);
    expect(
      one(text("a"), { left: { hidden: "src" }, op: "equals", value: "ADS" }, "x", { src: "ads" }),
    ).toBe(true);
  });

  it("compare text without case, and numbers and dates by order", () => {
    expect(one(text("a"), { left: { answer: "a" }, op: "equals", value: "Hello" }, "hello")).toBe(
      true,
    );
    expect(one(text("a"), { left: { answer: "a" }, op: "not_contains", value: "x" }, "abc")).toBe(
      true,
    );
    expect(one(num("a"), { left: { answer: "a" }, op: "gt", value: 9 }, 10)).toBe(true);
    expect(one(num("a"), { left: { answer: "a" }, op: "lte", value: 9 }, 10)).toBe(false);
    const date = q("a", { type: "date" });
    expect(one(date, { left: { answer: "a" }, op: "lt", value: "2027-01-01" }, "2026-12-31")).toBe(
      true,
    );
    expect(one(text("a"), { left: { var: "v" }, op: "equals", value: 3 }, "")).toBe(true);
  });

  it("find a phone number however the rule spells it", () => {
    const phone = q("a", { type: "phone" });
    const c = (op: Condition["op"], value: string): Condition => ({
      left: { answer: "a" },
      op,
      value,
    });
    const answer = "+442079460000";
    for (const typed of ["+442079460000", "+44 20 7946 0000", "+44 2079-460-000"])
      expect(one(phone, c("equals", typed), answer), typed).toBe(true);
    expect(one(phone, c("not_equals", "+44 20 7946 0000"), answer)).toBe(false);
    expect(one(phone, c("contains", "20 7946"), answer)).toBe(true);
    expect(one(phone, c("equals", "+44 20 7946 0001"), answer)).toBe(false);
    // Only phone numbers: in other text a space counts.
    expect(one(text("a"), c("equals", "a b"), "ab")).toBe(false);
  });

  it("compare decimals as people write them", () => {
    const passes = (op: Condition["op"], value: number) => {
      const set = [0.1, 0.7].map((n) => ({ var: "v", op: "add" as const, value: n }));
      const def = parse({
        layout: "steps",
        variables: [{ id: "v", initial: 0 }],
        questions: [
          text("a", { rules: [{ set }] }),
          text("b", { showIf: { match: "all", conditions: [{ left: { var: "v" }, op, value }] } }),
        ],
      });
      return walk(def, {}).path.includes("b");
    };
    expect(0.1 + 0.7).toBeLessThan(0.8); // what a computer makes of it
    expect(passes("gte", 0.8)).toBe(true);
    expect(passes("equals", 0.8)).toBe(true);
    expect(passes("lt", 0.8)).toBe(false);
    expect(passes("gte", 0.81)).toBe(false);
  });

  it("match picked options", () => {
    const multi = q("a", {
      type: "multiple_choice",
      options: [
        { id: "x", label: "X" },
        { id: "y", label: "Y" },
        { id: "z", label: "Z" },
      ],
    } as Partial<Question> & { type: "multiple_choice" });
    const c = (op: Condition["op"], value: string[]) => ({ left: { answer: "a" }, op, value });
    expect(one(multi, c("all_of", ["x", "y"]), ["y", "x", "z"])).toBe(true);
    expect(one(multi, c("all_of", ["x", "y"]), ["x"])).toBe(false);
    expect(one(multi, c("any_of", ["z"]), ["x"])).toBe(false);
    expect(one(multi, c("none_of", ["z"]), ["x"])).toBe(true);
  });
});

describe("evaluate", () => {
  const state = {
    answers: new Map<string, unknown>([
      ["n", 4],
      ["t", "text"],
    ]),
    vars: new Map([["v", 3]]),
  };
  const ev = (e: Expr) => evaluate(e, state);

  it("does arithmetic over answers, variables and numbers", () => {
    expect(
      ev({ op: "add", args: [{ var: "v" }, { op: "multiply", args: [{ answer: "n" }, 2] }] }),
    ).toBe(11);
    expect(ev({ op: "min", args: [{ var: "v" }, -1] })).toBe(-1);
    expect(ev({ op: "max", args: [{ var: "v" }, -1] })).toBe(3);
    expect(ev({ op: "round", args: [{ op: "divide", args: [7, 2] }] })).toBe(4);
    expect(ev({ op: "subtract", args: [0, 0] })).toBe(0);
  });

  it("counts missing or non-number answers and unknown variables as 0", () => {
    expect(ev({ answer: "missing" })).toBe(0);
    expect(ev({ answer: "t" })).toBe(0);
    expect(ev({ var: "nope" })).toBe(0);
  });

  it("never returns Infinity, NaN or -0", () => {
    expect(ev({ op: "divide", args: [5, 0] })).toBe(0);
    const big = Number.MAX_SAFE_INTEGER;
    expect(ev({ op: "multiply", args: [big, big] })).toBe(big);
    expect(ev({ op: "multiply", args: [-big, big] })).toBe(-big);
    expect(Object.is(ev({ op: "multiply", args: [-1, 0] }), 0)).toBe(true);
  });
});

describe("recall and hidden fields", () => {
  const def = parse({
    layout: "single",
    hiddenFields: [{ id: "src" }],
    variables: [{ id: "v", initial: 1 / 3 }],
    questions: [
      choice("pet"),
      q("tags", {
        type: "multiple_choice",
        options: [
          { id: "a", label: "Alpha" },
          { id: "b", label: "Beta" },
        ],
      } as Partial<Question> & { type: "multiple_choice" }),
      text("name"),
      q("addr", {
        type: "address",
        parts: { city: "required", country: "optional" },
      } as Partial<Question> & { type: "address" }),
      text("last", { label: "Hi {{q:name}} ({{q:pet}}; {{q:tags}}; {{q:addr}}) from {{h:src}}" }),
    ],
    endings: [{ id: "e", title: "{{v:v}} {{x:pet}}" }],
  });

  it("fills answers by label and leaves missing ones blank", () => {
    const w = walk(
      def,
      { pet: "yes", tags: ["b", "a"], name: "<b>Ann</b>", addr: { city: "Pune", country: "IN" } },
      { src: "ads" },
    );
    expect(recall(def.questions[4]?.label ?? "", def, w)).toBe(
      "Hi <b>Ann</b> (Yes; Beta, Alpha; Pune, IN) from ads",
    );
    expect(recall(def.endings?.[0]?.title ?? "", def, w)).toBe("0.33 {{x:pet}}");
    expect(recall("{{q:name}}|{{h:src}}", def, walk(def, {}))).toBe("|");
  });

  it("reads only the form's hidden fields from a link, cleaned and cut", () => {
    const long = "x".repeat(L.hiddenChars + 50);
    const params = new URLSearchParams({ src: ` a\u0000b\nc `, other: "drop me" });
    expect(hiddenFromLink(def, params)).toEqual({ src: "abc" });
    expect(hiddenFromLink(def, new URLSearchParams({ src: long })).src).toHaveLength(L.hiddenChars);
    expect(hiddenFromLink(def, new URLSearchParams({ src: "  " }))).toEqual({});
  });
});

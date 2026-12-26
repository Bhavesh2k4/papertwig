// fast-check generators for the form tests: valid definitions, valid answers for them,
// and answers that must be refused. Test-only; nothing outside *.test.ts imports this.

import fc from "fast-check";
import { isBusinessEmail } from "./email-domains.ts";
import type { FormDefinition } from "./form.ts";
import { isWeekend } from "./form-format.ts";
import type { Question } from "./form-questions.ts";
import {
  ADDRESS_PARTS,
  CONTACT_PARTS,
  FILE_KINDS,
  isSafeId,
  FORM_LIMITS as L,
  LAYOUTS,
  otherAnswer,
  RATING_ICONS,
} from "./form-rules.ts";

export const id = fc.stringMatching(/^[a-z0-9][a-z0-9_-]{0,11}$/).filter(isSafeId);
export const label = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ?,.'-]{0,39}$/).map((s) => s.trim());
const help = fc.option(fc.stringMatching(/^[A-Za-z0-9 .\n]{0,80}$/), { nil: undefined });

const items = (min: number, max: number) =>
  fc.uniqueArray(fc.record({ id, label }), {
    selector: (o) => o.id,
    minLength: min,
    maxLength: max,
  });

const isoDate = fc
  .date({
    min: new Date("1900-01-01T00:00:00Z"),
    max: new Date("2100-12-31T00:00:00Z"),
    noInvalidDate: true,
  })
  .map((d) => d.toISOString().slice(0, 10));

const flag = fc.option(fc.constant(true as const), { nil: undefined });
const country = fc.option(fc.constantFrom("GB", "IN", "US"), { nil: undefined });
const unit = fc.option(fc.constantFrom("₹", "$", "kg", "%"), { nil: undefined });

function partsSpec<T extends string>(names: readonly T[]) {
  return fc
    .subarray([...names], { minLength: 1 })
    .chain((shown) =>
      fc
        .tuple(...shown.map(() => fc.constantFrom("optional" as const, "required" as const)))
        .map((modes) => Object.fromEntries(shown.map((p, i) => [p, modes[i]]))),
    );
}

const lengths = (max: number) => ({
  minLength: fc.option(fc.integer({ min: 1, max: 20 }), { nil: undefined }),
  maxLength: fc.option(fc.integer({ min: 1, max }), { nil: undefined }),
});
const inOrder = (q: { minLength?: number | undefined; maxLength?: number | undefined }) =>
  q.minLength === undefined || q.maxLength === undefined || q.minLength <= q.maxLength;

const by: {
  [K in Question["type"]]: fc.Arbitrary<
    Omit<Extract<Question, { type: K }>, "id" | "label" | "help" | "required">
  >;
} = {
  short_text: fc
    .record({ type: fc.constant("short_text" as const), ...lengths(L.shortAnswerChars) })
    .filter(inOrder),
  long_text: fc
    .record({ type: fc.constant("long_text" as const), ...lengths(L.longAnswerChars) })
    .filter(inOrder),
  email: fc.record({
    type: fc.constant("email"),
    businessOnly: fc.option(fc.boolean(), { nil: undefined }),
  }),
  phone: fc.record({ type: fc.constant("phone"), country }),
  number: fc
    .tuple(
      fc.integer({ min: -1_000, max: 1_000 }),
      fc.integer({ min: 0, max: 1_000 }),
      fc.boolean(),
      fc.boolean(),
      unit,
    )
    .map(([min, span, integer, bounded, unit]) => ({
      type: "number" as const,
      integer,
      unit,
      ...(bounded ? { min, max: min + span } : {}),
    })),
  date: fc.tuple(isoDate, isoDate, fc.boolean(), flag, flag).map(([a, b, bounded, past, ends]) => {
    const [min, max] = [a, b].sort();
    // Bounded ranges may hold no weekday, or lie in the past: only one kind of limit at a time.
    return {
      type: "date" as const,
      ...(bounded ? { min, max } : { noPast: past, noWeekends: ends }),
    };
  }),
  address: fc.record({ type: fc.constant("address"), parts: partsSpec(ADDRESS_PARTS) }),
  contact: fc.record({
    type: fc.constant("contact"),
    parts: partsSpec(CONTACT_PARTS),
    country,
  }),
  single_choice: fc.record({
    type: fc.constant("single_choice"),
    options: items(1, 8),
    other: flag,
    shuffle: flag,
  }),
  dropdown: fc.record({ type: fc.constant("dropdown"), options: items(1, 12) }),
  multiple_choice: items(1, 8).chain((options) =>
    fc
      .tuple(
        fc.integer({ min: 1, max: options.length }),
        fc.integer({ min: 1, max: options.length }),
        fc.boolean(),
        flag,
      )
      .map(([a, b, bounded, other]) => ({
        type: "multiple_choice" as const,
        options,
        other,
        ...(bounded ? { minPicks: Math.min(a, b), maxPicks: Math.max(a, b) } : {}),
      })),
  ),
  picture_choice: fc.record({
    type: fc.constant("picture_choice"),
    options: fc.uniqueArray(fc.record({ id, label, imageId: fc.uuid({ version: 7 }) }), {
      selector: (o) => o.id,
      minLength: 1,
      maxLength: 6,
    }),
    multiple: fc.boolean(),
  }),
  rating: fc.record({
    type: fc.constant("rating"),
    scale: fc.integer({ min: 3, max: 10 }),
    icon: fc.option(fc.constantFrom(...RATING_ICONS), { nil: undefined }),
  }),
  opinion_scale: fc.record({
    type: fc.constant("opinion_scale"),
    start: fc.constantFrom(0 as const, 1 as const),
    end: fc.integer({ min: 5, max: 10 }),
    startLabel: fc.option(label, { nil: undefined }),
    endLabel: fc.option(label, { nil: undefined }),
  }),
  nps: fc.record({
    type: fc.constant("nps"),
    startLabel: fc.option(label, { nil: undefined }),
    endLabel: fc.option(label, { nil: undefined }),
  }),
  slider: fc
    .tuple(
      fc.integer({ min: -500, max: 500 }),
      fc.constantFrom(0.1, 0.5, 1, 5, 10),
      fc.integer({ min: 1, max: 100 }),
      unit,
    )
    .map(([min, step, steps, unit]) => ({
      type: "slider" as const,
      min,
      step,
      max: min + step * steps,
      unit,
    })),
  ranking: fc.record({ type: fc.constant("ranking"), options: items(2, 6) }),
  matrix: fc.record({
    type: fc.constant("matrix"),
    rows: items(1, 5),
    columns: items(2, 5),
    multiple: fc.boolean(),
  }),
  file_upload: fc.record({
    type: fc.constant("file_upload"),
    maxFiles: fc.integer({ min: 1, max: L.filesPerQuestion }),
    maxFileBytes: fc.integer({ min: 1, max: 10 * 1024 * 1024 }),
    kinds: fc.subarray([...FILE_KINDS], { minLength: 1 }),
  }),
  signature: fc.record({ type: fc.constant("signature") }),
  testimonial_consent: fc.record({ type: fc.constant("testimonial_consent") }),
};

export const question: fc.Arbitrary<Question> = fc
  .tuple(fc.oneof(...Object.values(by)), id, label, help, fc.boolean())
  .map(
    ([rest, qid, l, h, required]) =>
      ({
        ...rest,
        id: qid,
        label: l,
        required,
        ...(h === undefined ? {} : { help: h }),
      }) as Question,
  );

const questions = fc.uniqueArray(question, { selector: (q) => q.id, maxLength: 10 });

/** In the sections layout, split the questions in order into 1-4 sections. */
export const definition: fc.Arbitrary<FormDefinition> = fc
  .tuple(fc.constantFrom(...LAYOUTS), questions, fc.array(fc.nat(), { maxLength: 10 }))
  .map(([layout, qs, cuts]): FormDefinition => {
    if (layout !== "sections") return { layout, questions: qs };
    const count = 1 + ((cuts[0] ?? 0) % 4);
    const sections = Array.from({ length: count }, (_, k) => ({ id: `s${k}`, title: `Part ${k}` }));
    let k = 0;
    const placed = qs.map((q, i) => {
      if (i > 0 && k < count - 1 && (cuts[i] ?? 0) % 3 === 0) k++;
      return { ...q, section: `s${k}` };
    });
    return { layout, questions: placed, sections };
  });

const ids = (list: readonly { id: string }[]) => list.map((o) => o.id);
const text = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 .,]{0,30}$/).map((s) => s.trim());
// Ordinary addresses: z.email() refuses rare RFC forms like `!@a.aa` on purpose.
const emailValue = fc.stringMatching(
  /^[a-z0-9]{1,12}(\.[a-z0-9]{1,6})?@[a-z0-9]{1,12}\.[a-z]{2,6}$/,
);
const phoneValue = fc.stringMatching(/^\+[1-9]\d{6,14}$/);

function partsValue(spec: Record<string, string>, field: (p: string) => fc.Arbitrary<string>) {
  const entries = Object.entries(spec);
  return fc
    .tuple(
      ...entries.map(([p, mode]) =>
        mode === "required" ? field(p) : fc.option(field(p), { nil: undefined }),
      ),
    )
    .map((vals) => {
      const out: Record<string, string> = {};
      entries.forEach(([p], i) => {
        const v = vals[i];
        if (v !== undefined) out[p] = v;
      });
      return out;
    })
    .filter((o) => Object.keys(o).length > 0);
}

/** A valid, non-blank answer to one question. */
export function answerFor(q: Question): fc.Arbitrary<unknown> {
  switch (q.type) {
    case "short_text":
      return text
        .map((s) => s.slice(0, q.maxLength ?? L.shortAnswerChars).trim())
        .map((s) => (s === "" ? s : s.padEnd(q.minLength ?? 0, "x")))
        .filter((s) => s !== "");
    case "long_text":
      return text
        .map((s) => s.slice(0, q.maxLength ?? L.longAnswerChars).trim())
        .map((s) => (s === "" ? s : s.padEnd(q.minLength ?? 0, "x")))
        .filter((s) => s !== "");
    case "email":
      // A free-mail address too, unless "only business emails" would refuse it.
      return q.businessOnly
        ? emailValue.filter(isBusinessEmail)
        : fc.oneof(emailValue, fc.constant("someone@gmail.com"));
    case "phone":
      return phoneValue;
    case "number": {
      const min = q.min ?? -1_000_000;
      const max = q.max ?? 1_000_000;
      return q.integer
        ? fc.integer({ min: Math.ceil(min), max: Math.floor(max) })
        : fc
            .double({ min, max, noNaN: true, noDefaultInfinity: true })
            .map((n) => (Object.is(n, -0) ? 0 : n));
    }
    case "date":
      // Far-off days are never past, whenever the tests run.
      return (q.noPast ? isoDate.map((d) => `21${d.slice(2)}`) : isoDate).filter(
        (d) =>
          (q.min === undefined || d >= q.min) &&
          (q.max === undefined || d <= q.max) &&
          !Number.isNaN(Date.parse(d)) &&
          new Date(d).toISOString().startsWith(d) &&
          !(q.noWeekends && isWeekend(d)),
      );
    case "address":
      return partsValue(q.parts, (p) =>
        p === "country" ? fc.constantFrom("GB", "IN", "US", "DE") : text,
      );
    case "contact":
      return partsValue(q.parts, (p) =>
        p === "email" ? emailValue : p === "phone" ? phoneValue : text,
      );
    case "single_choice":
      return q.other
        ? fc.oneof(fc.constantFrom(...ids(q.options)), text.map(otherAnswer))
        : fc.constantFrom(...ids(q.options));
    case "dropdown":
      return fc.constantFrom(...ids(q.options));
    case "multiple_choice": {
      const picked = fc.subarray(ids(q.options), {
        minLength: q.minPicks ?? 1,
        maxLength: q.maxPicks ?? q.options.length,
      });
      // "Other" in place of the last one picked, so the count still fits.
      return q.other
        ? fc
            .tuple(picked, fc.option(text.map(otherAnswer)))
            .map(([p, other]) => (other === null ? p : [...p.slice(0, -1), other]))
        : picked;
    }
    case "picture_choice":
      return q.multiple
        ? fc.subarray(ids(q.options), { minLength: 1 })
        : fc.constantFrom(...ids(q.options));
    case "rating":
      return fc.integer({ min: 1, max: q.scale });
    case "opinion_scale":
      return fc.integer({ min: q.start, max: q.end });
    case "nps":
      return fc.integer({ min: 0, max: 10 });
    case "slider":
      return fc
        .integer({ min: 0, max: Math.round((q.max - q.min) / q.step) })
        .map((k) => q.min + k * q.step);
    case "ranking":
      return fc.shuffledSubarray(ids(q.options), { minLength: q.options.length });
    case "matrix": {
      const cell: fc.Arbitrary<string | string[]> = q.multiple
        ? fc.subarray(ids(q.columns), { minLength: 1 })
        : fc.constantFrom(...ids(q.columns));
      return fc
        .tuple(...q.rows.map(() => (q.required ? cell : fc.option(cell, { nil: undefined }))))
        .map((cells) =>
          Object.fromEntries(
            q.rows.flatMap((r, i) => (cells[i] === undefined ? [] : [[r.id, cells[i]]])),
          ),
        )
        .filter((o) => Object.keys(o).length > 0);
    }
    case "file_upload":
      return fc.uniqueArray(fc.uuid({ version: 7 }), { minLength: 1, maxLength: q.maxFiles });
    case "signature":
      return fc.uuid({ version: 7 });
    case "testimonial_consent":
      return fc.constant(true);
  }
}

/** Answers every required question and some optional ones. */
export function answersFor(def: FormDefinition): fc.Arbitrary<Record<string, unknown>> {
  return fc
    .tuple(
      ...def.questions.map((q) =>
        q.required ? answerFor(q) : fc.option(answerFor(q), { nil: undefined }),
      ),
    )
    .map((vals) =>
      Object.fromEntries(
        def.questions.flatMap((q, i) => (vals[i] === undefined ? [] : [[q.id, vals[i]]])),
      ),
    );
}

/** A form plus valid answers to it. */
export const filledForm = definition.chain((def) =>
  answersFor(def).map((answers) => ({ def, answers })),
);

/** A non-blank answer that must be refused for this question. */
export function wrongAnswerFor(q: Question): fc.Arbitrary<unknown> {
  // `true` is the one right answer to a testimonial permission.
  const always: fc.Arbitrary<unknown>[] =
    q.type === "testimonial_consent"
      ? [fc.constant({ NOT_A_KEY: "x" })]
      : [fc.constant(true), fc.constant({ NOT_A_KEY: "x" })];
  const extra: fc.Arbitrary<unknown>[] = (() => {
    switch (q.type) {
      case "short_text":
      case "long_text": {
        const max =
          q.maxLength ?? (q.type === "short_text" ? L.shortAnswerChars : L.longAnswerChars);
        const min = q.minLength ?? 1;
        return [
          fc.constant("x".repeat(max + 1)),
          fc.constant(42),
          fc.constant("a\u0000b"),
          ...(min > 1 ? [fc.constant("x".repeat(min - 1))] : []),
        ];
      }
      case "email":
        return [
          fc.constantFrom("not-an-email", "a@", "@b.com", "a b@c.com"),
          ...(q.businessOnly ? [fc.constant("someone@gmail.com")] : []),
        ];
      case "phone":
        return [fc.constantFrom("12345", "+0123456789", "+12", "call me", "+1234567890123456")];
      case "number":
        return [
          fc.constant("5"),
          ...(q.integer ? [fc.constant((q.min ?? 0) + 0.5)] : []),
          ...(q.min !== undefined ? [fc.constant(q.min - 1)] : []),
          ...(q.max !== undefined ? [fc.constant(q.max + 1)] : []),
        ];
      case "date":
        return [
          fc.constantFrom("2026-02-30", "2025-02-29", "2026-13-01", "26-01-01", "2026-1-1"),
          ...(q.noPast ? [fc.constant("2001-01-01")] : []),
          ...(q.noWeekends ? [fc.constant("2026-12-26")] : []),
          ...(q.min !== undefined && q.min > "1000-01-01" ? [fc.constant("1000-01-01")] : []),
          ...(q.max !== undefined && q.max < "9999-12-31" ? [fc.constant("9999-12-31")] : []),
        ];
      case "address":
      case "contact": {
        const parts: Record<string, string> = q.parts;
        const shown = Object.keys(parts);
        const optional = shown.filter((p) => parts[p] === "optional");
        const someRequired = shown.length > optional.length;
        const fill = (p: string) =>
          p === "country" ? "GB" : p === "email" ? "a@b.co" : p === "phone" ? "+441234567890" : "x";
        return [
          ...(shown.includes("country") ? [fc.constant({ country: "gb1" })] : []),
          ...(shown.includes("email") ? [fc.constant({ email: "nope" })] : []),
          // Only optional parts filled while a required part is empty.
          ...(someRequired && optional.length > 0
            ? [fc.constant(Object.fromEntries(optional.map((p) => [p, fill(p)])))]
            : []),
        ];
      }
      case "single_choice":
      case "dropdown":
        return [
          fc.constant("NOT_AN_OPTION"),
          fc.constant(ids(q.options)),
          // Typed for an "Other" the question does not have, or nothing typed for one it has.
          fc.constant(otherAnswer("other" in q && q.other ? " " : "Podcast")),
        ];
      case "multiple_choice":
        return [
          fc.constant(["NOT_AN_OPTION"]),
          fc.constant(q.other ? ["a", "b"].map(otherAnswer) : [otherAnswer("Podcast")]),
          ...(q.options.length >= 1 ? [fc.constant([ids(q.options)[0], ids(q.options)[0]])] : []),
          ...(q.maxPicks !== undefined && q.maxPicks < q.options.length
            ? [fc.constant(ids(q.options))]
            : []),
        ];
      case "picture_choice":
        return [fc.constant(q.multiple ? ["NOT_AN_OPTION"] : "NOT_AN_OPTION")];
      case "rating":
        return [fc.constantFrom(0, q.scale + 1, 1.5)];
      case "opinion_scale":
        return [fc.constantFrom(q.start - 1, q.end + 1, 2.5)];
      case "nps":
        return [fc.constantFrom(-1, 11, 5.5)];
      case "slider":
        return [fc.constantFrom(q.min - q.step, q.max + q.step, q.min + q.step / 2)];
      case "ranking":
        return [
          fc.constant(ids(q.options).slice(1)),
          fc.constant([...ids(q.options).slice(1), ids(q.options)[1]]),
        ];
      case "matrix":
        return [
          fc.constant({ NOT_A_ROW: ids(q.columns)[0] }),
          fc.constant({ [ids(q.rows)[0] ?? "r"]: "NOT_A_COLUMN" }),
        ];
      case "file_upload":
        return [
          fc.constant(["not-a-uuid"]),
          fc.uniqueArray(fc.uuid({ version: 7 }), {
            minLength: q.maxFiles + 1,
            maxLength: q.maxFiles + 1,
          }),
        ];
      case "signature":
        return [fc.constant("not-a-uuid")];
      case "testimonial_consent":
        return [fc.constant(false), fc.constant("yes"), fc.constant(1)];
    }
  })();
  return fc.oneof(...always, ...extra);
}

// Builds the Zod validator for a submission from a form definition. The server runs it on
// every submit (ARCHITECTURE.md, Submit) with `shown` set to the logic walk's path
// (form-submission.ts): answers to questions the visitor never saw are dropped, and only
// shown questions can be required.

import { z } from "zod";
import { BUSINESS_EMAIL_MESSAGE, isBusinessEmail } from "./email-domains.ts";
import type { FormDefinition } from "./form.ts";
import { dateText, earliestToday, isWeekend, numberText } from "./form-format.ts";
import type { Question } from "./form-questions.ts";
import {
  compactPhone,
  isWhole,
  jsonBytes,
  FORM_LIMITS as L,
  OTHER_ID,
  otherAnswer,
  otherText,
  PHONE_PATTERN,
  REQUIRED_MESSAGE,
} from "./form-rules.ts";

export type Answers = Record<string, unknown>;

export function buildAnswerValidator(
  def: FormDefinition,
  shown: ReadonlySet<string> = new Set(def.questions.map((q) => q.id)),
): z.ZodType<Answers> {
  const ids = new Set(def.questions.map((q) => q.id));
  const checks = def.questions
    .filter((q) => shown.has(q.id))
    .map((q) => ({ q, schema: answerSchema(q) }));
  return z.unknown().transform((input, ctx): Answers => {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: "custom", message: "Send the answers as an object." });
      return z.NEVER;
    }
    if (jsonBytes(input) > L.answerBytes) {
      ctx.addIssue({ code: "custom", message: "These answers are too long to send." });
      return z.NEVER;
    }
    const raw = input as Record<string, unknown>;
    for (const key of Object.keys(raw)) {
      if (!ids.has(key))
        ctx.addIssue({ code: "custom", message: "This form has no such question.", path: [key] });
    }
    // Built with fromEntries, so even a key named __proto__ stays an own property.
    const out: [string, unknown][] = [];
    for (const { q, schema } of checks) {
      const value = clean(Object.hasOwn(raw, q.id) ? raw[q.id] : undefined);
      if (value === undefined) {
        if (q.required) ctx.addIssue({ code: "custom", message: REQUIRED_MESSAGE, path: [q.id] });
        continue;
      }
      const result = schema.safeParse(value);
      if (result.success) out.push([q.id, result.data]);
      else {
        for (const issue of result.error.issues) {
          ctx.addIssue({ code: "custom", message: issue.message, path: [q.id, ...issue.path] });
        }
      }
    }
    return Object.fromEntries(out);
  });
}

/**
 * Every answer that is valid for its own question, and nothing else: invalid, blank or
 * unknown values are left out rather than refused. Only for walking the logic before the
 * real check; buildAnswerValidator then refuses what was wrong on the path.
 */
export function readAnswers(def: FormDefinition, input: unknown): Answers {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  if (jsonBytes(input) > L.answerBytes) return {};
  const raw = input as Record<string, unknown>;
  const out: [string, unknown][] = [];
  for (const q of def.questions) {
    const value = clean(Object.hasOwn(raw, q.id) ? raw[q.id] : undefined);
    if (value === undefined) continue;
    const result = answerSchema(q).safeParse(value);
    if (result.success) out.push([q.id, result.data]);
  }
  return Object.fromEntries(out);
}

/** Trim strings; turn blank strings, null, empty lists and all-blank objects into undefined. */
function clean(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.trim() === "" ? undefined : value.trim();
  if (Array.isArray(value)) return value.length === 0 ? undefined : value;
  if (typeof value === "object") {
    const kept = Object.entries(value)
      .map(([k, v]) => [k, clean(v)] as const)
      .filter(([, v]) => v !== undefined);
    return kept.length === 0 ? undefined : Object.fromEntries(kept);
  }
  return value;
}

// Postgres jsonb cannot store U+0000, so no answer text may contain it.
const text = (max: number, min = 0) =>
  z
    .string()
    .min(min, `Use ${min} characters or more.`)
    .max(max, `Use ${max} characters or fewer.`)
    .refine((s) => !s.includes("\u0000"), "Remove the invalid character.");

const email = z.email("Enter a valid email address.").max(L.emailChars);
const phone = z
  .string()
  .transform(compactPhone)
  .pipe(
    z
      .string()
      .regex(PHONE_PATTERN, "Enter the number with its country code, like +44 20 7946 0000."),
  );

const oneOf = (items: readonly { id: string }[]) =>
  z.enum(items.map((i) => i.id) as [string, ...string[]], "Pick one of the options.");

/** An option, or with "Other" on what was typed for it, trimmed. */
const choice = (q: { options: readonly { id: string }[]; other?: true | undefined }) => {
  const option = oneOf(q.options);
  if (!q.other) return option;
  const typed = z
    .string()
    .transform((s) => (otherText(s) ?? "").trim())
    .pipe(text(L.optionChars, 0).min(1, "Type your answer beside “Other”."))
    .transform(otherAnswer);
  return z.unknown().transform((v, ctx): string => {
    const other = typeof v === "string" && otherText(v) !== null;
    const result = (other ? typed : option).safeParse(v);
    if (result.success) return result.data;
    ctx.addIssue({ code: "custom", message: result.error.issues[0]?.message ?? "" });
    return z.NEVER;
  });
};

const picks = (items: readonly { id: string }[], min: number, max: number) =>
  limited(oneOf(items), min, max);

const limited = (item: z.ZodType<string>, min: number, max: number) =>
  z
    .array(item)
    .min(min, `Pick at least ${min}.`)
    .max(max, `Pick at most ${max}.`)
    .refine((ids) => {
      // "Other" counts once, whatever was typed.
      const picked = ids.map((id) => (otherText(id) === null ? id : OTHER_ID));
      return new Set(picked).size === ids.length;
    }, "Pick each option once.");

const whole = (min: number, max: number) => z.int().min(min).max(max);

function partsAnswer(
  spec: Partial<Record<string, "optional" | "required">>,
  field: (part: string) => z.ZodType,
) {
  const shape: Record<string, z.ZodType> = {};
  for (const [part, mode] of Object.entries(spec)) {
    shape[part] = mode === "required" ? field(part) : field(part).optional();
  }
  return z.strictObject(shape);
}

function answerSchema(q: Question): z.ZodType {
  switch (q.type) {
    case "short_text":
      return text(q.maxLength ?? L.shortAnswerChars, q.minLength);
    case "long_text":
      return text(q.maxLength ?? L.longAnswerChars, q.minLength);
    case "email":
      return q.businessOnly ? email.refine(isBusinessEmail, BUSINESS_EMAIL_MESSAGE) : email;
    case "phone":
      return phone;
    case "number": {
      let n = z.number("Enter a number.");
      if (q.integer) n = n.refine(Number.isInteger, "Enter a whole number.");
      if (q.min !== undefined) n = n.min(q.min, `Enter ${numberText(q.min, q.unit)} or more.`);
      if (q.max !== undefined) n = n.max(q.max, `Enter ${numberText(q.max, q.unit)} or less.`);
      return n;
    }
    case "date":
      return z.iso
        .date("Enter a real date.")
        .refine((d) => q.min === undefined || d >= q.min, `Pick ${dateText(q.min ?? "")} or later.`)
        .refine(
          (d) => q.max === undefined || d <= q.max,
          `Pick ${dateText(q.max ?? "")} or earlier.`,
        )
        .refine((d) => !q.noPast || d >= earliestToday(), "Pick today or a later day.")
        .refine((d) => !q.noWeekends || !isWeekend(d), "Pick a day from Monday to Friday.");
    case "address":
      return partsAnswer(q.parts, (part) =>
        part === "country" ? z.string().regex(/^[A-Z]{2}$/, "Pick a country.") : text(L.partChars),
      );
    case "contact":
      return partsAnswer(q.parts, (part) =>
        part === "email" ? email : part === "phone" ? phone : text(L.partChars),
      );
    case "single_choice":
      return choice(q);
    case "dropdown":
      return oneOf(q.options);
    case "multiple_choice":
      return limited(choice(q), q.minPicks ?? 1, q.maxPicks ?? q.options.length + 1);
    case "picture_choice":
      return q.multiple
        ? picks(q.options, q.minPicks ?? 1, q.maxPicks ?? q.options.length)
        : oneOf(q.options);
    case "rating":
      return whole(1, q.scale);
    case "opinion_scale":
      return whole(q.start, q.end);
    case "nps":
      return whole(0, 10);
    case "slider":
      return z
        .number()
        .min(q.min)
        .max(q.max)
        .refine((v) => isWhole((v - q.min) / q.step), "Pick a value on the slider.");
    case "ranking":
      return picks(q.options, q.options.length, q.options.length);
    case "matrix": {
      const cell = q.multiple ? picks(q.columns, 1, q.columns.length) : oneOf(q.columns);
      const shape: Record<string, z.ZodType> = {};
      for (const row of q.rows) shape[row.id] = q.required ? cell : cell.optional();
      return z.strictObject(shape);
    }
    case "file_upload":
      return z
        .array(z.uuid())
        .min(1)
        .max(q.maxFiles, `Upload at most ${q.maxFiles} files.`)
        .refine((ids) => new Set(ids).size === ids.length, "Each file once.");
    case "signature":
      return z.uuid("Sign again.");
    case "testimonial_consent":
      return z.literal(true, "Tick the box, or leave it.");
  }
}

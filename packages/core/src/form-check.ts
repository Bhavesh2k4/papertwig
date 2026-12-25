// Answer checks with no Zod import, for the renderer in the browser (ARCHITECTURE.md,
// performance budgets: client code never imports modules that build Zod schemas). The
// server's buildAnswerValidator stays the authority; a property test holds the two to the
// same verdict, and validAnswers to the same output as readAnswers, on generated answers.
// The email, UUID and date patterns are Zod 4's own (zod/v4/core/regexes.js).

import { BUSINESS_EMAIL_MESSAGE, isBusinessEmail } from "./email-domains.ts";
import type { FormDefinition } from "./form.ts";
import { dateText, earliestToday, isWeekend, numberText } from "./form-format.ts";
import type { Question } from "./form-questions.ts";
import {
  compactPhone,
  isWhole,
  FORM_LIMITS as L,
  otherAnswer,
  otherText,
  PHONE_PATTERN,
  REQUIRED_MESSAGE,
} from "./form-rules.ts";

const EMAIL =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
const UUID =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;
const DATE =
  /^(?:(?:\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-(?:(?:0[13578]|1[02])-(?:0[1-9]|[12]\d|3[01])|(?:0[469]|11)-(?:0[1-9]|[12]\d|30)|(?:02)-(?:0[1-9]|1\d|2[0-8])))$/;
const COUNTRY = /^[A-Z]{2}$/;

/** A checked answer, or why it was refused. */
export type Checked = { ok: true; value: unknown } | { ok: false; message: string };

const ok = (value: unknown): Checked => ({ ok: true, value });
const no = (message: string): Checked => ({ ok: false, message });

/** Trim strings; turn blank strings, null, empty lists and all-blank objects into undefined. */
export function cleanAnswer(value: unknown): unknown {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.trim() === "" ? undefined : value.trim();
  if (Array.isArray(value)) return value.length === 0 ? undefined : value;
  if (typeof value === "object") {
    const kept = Object.entries(value)
      .map(([k, v]) => [k, cleanAnswer(v)] as const)
      .filter(([, v]) => v !== undefined);
    return kept.length === 0 ? undefined : Object.fromEntries(kept);
  }
  return value;
}

/**
 * The problem with one question's answer as the visitor left it, or null if it is fine.
 * Blank counts as fine unless the question is required.
 */
export function answerProblem(q: Question, raw: unknown): string | null {
  const value = cleanAnswer(raw);
  if (value === undefined) return q.required ? REQUIRED_MESSAGE : null;
  const result = checkAnswer(q, value);
  return result.ok ? null : result.message;
}

/**
 * Every answer that is valid for its own question, and nothing else, like the server's
 * readAnswers. The renderer walks the logic with this.
 */
export function validAnswers(def: FormDefinition, input: unknown): Record<string, unknown> {
  if (!isRecord(input)) return {};
  const out: [string, unknown][] = [];
  for (const q of def.questions) {
    const value = cleanAnswer(Object.hasOwn(input, q.id) ? input[q.id] : undefined);
    if (value === undefined) continue;
    const result = checkAnswer(q, value);
    if (result.ok) out.push([q.id, result.value]);
  }
  return Object.fromEntries(out);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function text(v: unknown, max: number, min = 0): Checked {
  if (typeof v !== "string") return no("Enter some text.");
  if (v.length < min) return no(`Use ${min} characters or more.`);
  if (v.length > max) return no(`Use ${max} characters or fewer.`);
  if (v.includes("\u0000")) return no("Remove the invalid character.");
  return ok(v);
}

function email(v: unknown): Checked {
  if (typeof v !== "string" || !EMAIL.test(v) || v.length > L.emailChars) {
    return no("Enter a valid email address.");
  }
  return ok(v);
}

function phone(v: unknown): Checked {
  if (typeof v !== "string") return no("Enter a phone number.");
  const compact = compactPhone(v);
  if (!PHONE_PATTERN.test(compact)) {
    return no("Enter the number with its country code, like +44 20 7946 0000.");
  }
  return ok(compact);
}

function oneOf(v: unknown, items: readonly { id: string }[]): Checked {
  if (typeof v !== "string" || !items.some((i) => i.id === v)) {
    return no("Pick one of the options.");
  }
  return ok(v);
}

/** An option, or with `other` what was typed for "Other", trimmed. */
function choice(v: unknown, q: { options: readonly { id: string }[]; other?: true | undefined }) {
  const typed = q.other && typeof v === "string" ? otherText(v) : null;
  if (typed === null) return oneOf(v, q.options);
  const said = typed.trim();
  if (said === "") return no("Type your answer beside “Other”.");
  const checked = text(said, L.optionChars);
  return checked.ok ? ok(otherAnswer(said)) : checked;
}

/** Several choices, with at most one "Other". */
function choices(v: unknown, q: Extract<Question, { type: "multiple_choice" }>): Checked {
  const each = Array.isArray(v) ? v.map((x) => choice(x, q)) : [no("Pick one of the options.")];
  const bad = each.find((c) => !c.ok);
  if (bad) return bad;
  const ids = each.map((c) => (c.ok ? c.value : null));
  const others = ids.filter((id) => typeof id === "string" && otherText(id) !== null);
  if (others.length > 1) return no("Pick each option once.");
  const items = [...q.options, ...others.map((id) => ({ id: String(id) }))];
  const most = q.maxPicks ?? q.options.length + 1;
  return picks(ids, items, q.minPicks ?? 1, most);
}

function picks(v: unknown, items: readonly { id: string }[], min: number, max: number): Checked {
  if (!Array.isArray(v)) return no("Pick one of the options.");
  if (!v.every((x) => oneOf(x, items).ok)) return no("Pick one of the options.");
  if (v.length < min) return no(`Pick at least ${min}.`);
  if (v.length > max) return no(`Pick at most ${max}.`);
  if (new Set(v).size !== v.length) return no("Pick each option once.");
  return ok(v);
}

function whole(v: unknown, min: number, max: number): Checked {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < min || v > max) {
    return no(`Pick a whole number from ${min} to ${max}.`);
  }
  return ok(v);
}

function uuid(v: unknown): boolean {
  return typeof v === "string" && UUID.test(v);
}

/** Address and contact: only the form's parts, each valid, required ones present. */
function parts(
  v: unknown,
  spec: Partial<Record<string, "optional" | "required">>,
  field: (part: string, value: unknown) => Checked,
): Checked {
  if (!isRecord(v)) return no("Fill in the parts shown.");
  const out: [string, unknown][] = [];
  for (const key of Object.keys(v)) {
    if (!Object.hasOwn(spec, key)) return no("Fill in the parts shown.");
  }
  for (const [part, mode] of Object.entries(spec)) {
    const value = Object.hasOwn(v, part) ? v[part] : undefined;
    if (value === undefined) {
      if (mode === "required") return no("Fill in every required part.");
      continue;
    }
    const result = field(part, value);
    if (!result.ok) return result;
    out.push([part, result.value]);
  }
  return ok(Object.fromEntries(out));
}

/** Check a non-blank, cleaned answer against its question. */
function checkAnswer(q: Question, v: unknown): Checked {
  switch (q.type) {
    case "short_text":
      return text(v, q.maxLength ?? L.shortAnswerChars, q.minLength);
    case "long_text":
      return text(v, q.maxLength ?? L.longAnswerChars, q.minLength);
    case "email": {
      const result = email(v);
      if (result.ok && q.businessOnly && !isBusinessEmail(String(result.value))) {
        return no(BUSINESS_EMAIL_MESSAGE);
      }
      return result;
    }
    case "phone":
      return phone(v);
    case "number":
      if (typeof v !== "number" || !Number.isFinite(v)) return no("Enter a number.");
      if (q.integer && !Number.isInteger(v)) return no("Enter a whole number.");
      if (q.min !== undefined && v < q.min)
        return no(`Enter ${numberText(q.min, q.unit)} or more.`);
      if (q.max !== undefined && v > q.max)
        return no(`Enter ${numberText(q.max, q.unit)} or less.`);
      return ok(v);
    case "date":
      if (typeof v !== "string" || !DATE.test(v)) return no("Enter a real date.");
      if (q.min !== undefined && v < q.min) return no(`Pick ${dateText(q.min)} or later.`);
      if (q.max !== undefined && v > q.max) return no(`Pick ${dateText(q.max)} or earlier.`);
      if (q.noPast && v < earliestToday()) return no("Pick today or a later day.");
      if (q.noWeekends && isWeekend(v)) return no("Pick a day from Monday to Friday.");
      return ok(v);
    case "address":
      return parts(v, q.parts, (part, x) =>
        part === "country"
          ? typeof x === "string" && COUNTRY.test(x)
            ? ok(x)
            : no("Pick a country.")
          : text(x, L.partChars),
      );
    case "contact":
      return parts(v, q.parts, (part, x) =>
        part === "email" ? email(x) : part === "phone" ? phone(x) : text(x, L.partChars),
      );
    case "single_choice":
      return choice(v, q);
    case "dropdown":
      return oneOf(v, q.options);
    case "multiple_choice":
      return choices(v, q);
    case "picture_choice":
      return q.multiple
        ? picks(v, q.options, q.minPicks ?? 1, q.maxPicks ?? q.options.length)
        : oneOf(v, q.options);
    case "rating":
      return whole(v, 1, q.scale);
    case "opinion_scale":
      return whole(v, q.start, q.end);
    case "nps":
      return whole(v, 0, 10);
    case "slider":
      if (typeof v !== "number" || !Number.isFinite(v) || v < q.min || v > q.max) {
        return no("Pick a value on the slider.");
      }
      return isWhole((v - q.min) / q.step) ? ok(v) : no("Pick a value on the slider.");
    case "ranking":
      return picks(v, q.options, q.options.length, q.options.length).ok
        ? ok(v)
        : no("Place every option.");
    case "matrix":
      return matrix(q, v);
    case "file_upload":
      if (!Array.isArray(v) || !v.every(uuid)) return no("Upload the files again.");
      if (v.length > q.maxFiles) return no(`Upload at most ${q.maxFiles} files.`);
      return new Set(v).size === v.length ? ok(v) : no("Each file once.");
    case "signature":
      return uuid(v) ? ok(v) : no("Sign again.");
    case "testimonial_consent":
      return v === true ? ok(true) : no("Tick the box, or leave it.");
  }
}

function matrix(q: Extract<Question, { type: "matrix" }>, v: unknown): Checked {
  if (!isRecord(v)) return no("Answer each row.");
  for (const key of Object.keys(v)) {
    if (!q.rows.some((r) => r.id === key)) return no("Answer each row.");
  }
  for (const row of q.rows) {
    const cell = Object.hasOwn(v, row.id) ? v[row.id] : undefined;
    if (cell === undefined) {
      if (q.required) return no("Answer each row.");
      continue;
    }
    const result = q.multiple
      ? picks(cell, q.columns, 1, q.columns.length)
      : oneOf(cell, q.columns);
    if (!result.ok) return no("Answer each row.");
  }
  return ok(v);
}

// One Zod schema per question type (PRODUCT.md, Pitcher Forms). Each checks only itself:
// its own ids, ranges and lists. Checks across questions are in form.ts and
// form-logic-schema.ts.

import { z } from "zod";
import { ConditionGroupSchema, RuleSchema } from "./form-logic-schema.ts";
import {
  ADDRESS_PARTS,
  CONTACT_PARTS,
  FILE_KINDS,
  isSafeId,
  isWhole,
  FORM_LIMITS as L,
  MAX_FILE_BYTES,
} from "./form-rules.ts";

/** True if s has a control character (U+0000-U+001F or U+007F), other than allowed ones. */
export function hasControl(s: string, allowNewline: boolean): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if ((c < 0x20 || c === 0x7f) && !(allowNewline && c === 0x0a)) return true;
  }
  return false;
}

export const FormItemId = z
  .string()
  .refine(
    isSafeId,
    "Use 1 to 32 lower-case letters, digits, - or _, starting with a letter or digit.",
  );

/** One line of plain text shown to visitors: trimmed, no control characters. */
export const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1, "Enter some text.")
    .max(max, `Use ${max} characters or fewer.`)
    .refine((s) => !hasControl(s, false), "Remove line breaks and control characters.");

export const Help = z
  .string()
  .trim()
  .max(L.helpChars, `Use ${L.helpChars} characters or fewer.`)
  .refine((s) => !hasControl(s, true), "Remove control characters.")
  .optional();

const Option = z.strictObject({ id: FormItemId, label: line(L.optionChars) });
// A picture option's image is an upload id. A draft may have options without one yet (the
// owner adds the option, then its picture); a FormDefinition, and so a publish, needs
// every picture (form.ts).
const PictureOption = z.strictObject({
  id: FormItemId,
  label: line(L.optionChars),
  imageId: z.uuid().optional(),
});

/** Finite and small enough that arithmetic on it stays exact. */
const SafeNumber = z
  .number()
  .refine((n) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER, "Number too large.");

const base = {
  id: FormItemId,
  label: line(L.labelChars),
  help: Help,
  required: z.boolean(),
  /** Sections layout only: the section this question is in. */
  section: FormItemId.optional(),
  /** Shown only when this holds; it may use earlier questions only. */
  showIf: ConditionGroupSchema.optional(),
  /** Run after this question, in order (form-logic.ts, walk). */
  rules: z
    .array(RuleSchema)
    .max(L.rulesPerQuestion, `Use ${L.rulesPerQuestion} rules or fewer.`)
    .optional(),
  /** One question at a time: the text of its button instead of "Next" or "Submit". */
  button: line(L.buttonChars).optional(),
};

/** "Prefill from link": the answer starts as the link's ?<name>= value (PREFILL_TYPES). */
const prefill = { prefill: FormItemId.optional() };

function uniqueIds(items: readonly { id: string }[], ctx: z.RefinementCtx, path: string) {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: "custom", message: "Ids must be unique.", path: [path, i, "id"] });
    }
    seen.add(item.id);
  });
}

function ordered(
  ctx: z.RefinementCtx,
  low: number | string | undefined,
  high: number | string | undefined,
  path: string,
) {
  if (low !== undefined && high !== undefined && low > high) {
    ctx.addIssue({
      code: "custom",
      message: "The lowest value is above the highest.",
      path: [path],
    });
  }
}

const choices = (max: number, min = 1) =>
  z
    .array(Option)
    .min(min, `Add at least ${min} option${min === 1 ? "" : "s"}.`)
    .max(max, `Use ${max} options or fewer.`);

const parts = <T extends readonly [string, ...string[]]>(names: T) =>
  z
    .partialRecord(z.enum(names), z.enum(["optional", "required"]))
    .refine((p) => Object.keys(p).length > 0, "Show at least one part.");

export const ShortText = z.strictObject({
  ...base,
  ...prefill,
  type: z.literal("short_text"),
  maxLength: z.int().min(1).max(L.shortAnswerChars).optional(),
});
export const LongText = z.strictObject({
  ...base,
  ...prefill,
  type: z.literal("long_text"),
  maxLength: z.int().min(1).max(L.longAnswerChars).optional(),
});
export const Email = z.strictObject({
  ...base,
  ...prefill,
  type: z.literal("email"),
  /** Refuse addresses at free mail providers (email-domains.ts). */
  businessOnly: z.boolean().optional(),
});
export const Phone = z.strictObject({ ...base, ...prefill, type: z.literal("phone") });

export const NumberQuestion = z
  .strictObject({
    ...base,
    ...prefill,
    type: z.literal("number"),
    min: SafeNumber.optional(),
    max: SafeNumber.optional(),
    integer: z.boolean(),
  })
  .superRefine((q, ctx) => ordered(ctx, q.min, q.max, "max"));

export const DateQuestion = z
  .strictObject({
    ...base,
    type: z.literal("date"),
    min: z.iso.date().optional(),
    max: z.iso.date().optional(),
  })
  .superRefine((q, ctx) => ordered(ctx, q.min, q.max, "max"));

export const Address = z.strictObject({
  ...base,
  type: z.literal("address"),
  parts: parts(ADDRESS_PARTS),
});
export const Contact = z.strictObject({
  ...base,
  type: z.literal("contact"),
  parts: parts(CONTACT_PARTS),
});

export const SingleChoice = z
  .strictObject({ ...base, type: z.literal("single_choice"), options: choices(L.options) })
  .superRefine((q, ctx) => uniqueIds(q.options, ctx, "options"));

export const Dropdown = z
  .strictObject({ ...base, type: z.literal("dropdown"), options: choices(L.dropdownOptions) })
  .superRefine((q, ctx) => uniqueIds(q.options, ctx, "options"));

export const MultipleChoice = z
  .strictObject({
    ...base,
    type: z.literal("multiple_choice"),
    options: choices(L.options),
    minPicks: z.int().min(1).optional(),
    maxPicks: z.int().min(1).optional(),
  })
  .superRefine((q, ctx) => {
    uniqueIds(q.options, ctx, "options");
    ordered(ctx, q.minPicks, q.maxPicks, "maxPicks");
    for (const key of ["minPicks", "maxPicks"] as const) {
      const n = q[key];
      if (n !== undefined && n > q.options.length) {
        ctx.addIssue({ code: "custom", message: "More picks than options.", path: [key] });
      }
    }
  });

export const PictureChoice = z
  .strictObject({
    ...base,
    type: z.literal("picture_choice"),
    options: z.array(PictureOption).min(1).max(L.options),
    multiple: z.boolean(),
  })
  .superRefine((q, ctx) => uniqueIds(q.options, ctx, "options"));

export const Rating = z.strictObject({
  ...base,
  type: z.literal("rating"),
  scale: z.int().min(3).max(10),
});

export const OpinionScale = z.strictObject({
  ...base,
  type: z.literal("opinion_scale"),
  start: z.union([z.literal(0), z.literal(1)]),
  end: z.int().min(5).max(10),
  startLabel: line(L.optionChars).optional(),
  endLabel: line(L.optionChars).optional(),
});

export const Nps = z.strictObject({ ...base, type: z.literal("nps") });

export const Slider = z
  .strictObject({
    ...base,
    type: z.literal("slider"),
    min: SafeNumber,
    max: SafeNumber,
    step: SafeNumber.refine((n) => n > 0, "Step must be above zero."),
  })
  .superRefine((q, ctx) => {
    const steps = (q.max - q.min) / q.step;
    if (!(q.min < q.max)) {
      ctx.addIssue({
        code: "custom",
        message: "The lowest value must be below the highest.",
        path: ["max"],
      });
    } else if (!isWhole(steps) || steps > L.sliderSteps) {
      ctx.addIssue({
        code: "custom",
        message: `The range must split into at most ${L.sliderSteps} equal steps.`,
        path: ["step"],
      });
    }
  });

export const Ranking = z
  .strictObject({
    ...base,
    type: z.literal("ranking"),
    options: choices(L.rankingOptions, 2),
  })
  .superRefine((q, ctx) => uniqueIds(q.options, ctx, "options"));

export const Matrix = z
  .strictObject({
    ...base,
    type: z.literal("matrix"),
    rows: z.array(Option).min(1).max(L.matrixRows),
    columns: z.array(Option).min(2).max(L.matrixColumns),
    multiple: z.boolean(),
  })
  .superRefine((q, ctx) => {
    uniqueIds(q.rows, ctx, "rows");
    uniqueIds(q.columns, ctx, "columns");
  });

export const FileUpload = z
  .strictObject({
    ...base,
    type: z.literal("file_upload"),
    maxFiles: z.int().min(1).max(L.filesPerQuestion),
    maxFileBytes: z.int().min(1).max(MAX_FILE_BYTES),
    kinds: z.array(z.enum(FILE_KINDS)).min(1),
  })
  .superRefine((q, ctx) => {
    if (new Set(q.kinds).size !== q.kinds.length) {
      ctx.addIssue({ code: "custom", message: "List each kind once.", path: ["kinds"] });
    }
  });

export const Signature = z.strictObject({ ...base, type: z.literal("signature") });

/** A box to tick, its label the statement agreed to; ticked is `true`, unticked no answer. */
export const TestimonialConsent = z.strictObject({
  ...base,
  type: z.literal("testimonial_consent"),
});

export const Question = z.discriminatedUnion("type", [
  ShortText,
  LongText,
  Email,
  Phone,
  NumberQuestion,
  DateQuestion,
  Address,
  Contact,
  SingleChoice,
  MultipleChoice,
  Dropdown,
  PictureChoice,
  Rating,
  OpinionScale,
  Nps,
  Slider,
  Ranking,
  Matrix,
  FileUpload,
  Signature,
  TestimonialConsent,
]);
export type Question = z.infer<typeof Question>;

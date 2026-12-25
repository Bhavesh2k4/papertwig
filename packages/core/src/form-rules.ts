// Form rules with no Zod import, so client components (renderer, builder) can use them
// without shipping Zod to the browser (ARCHITECTURE.md, performance budgets).
// form-questions.ts and form.ts build the schemas. Caps here are the same on every plan
// and guard input; limits that differ by plan live in plans.ts (DECISIONS, 2026-12-08).

import { PLANS } from "./plans.ts";

export const QUESTION_TYPES = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "number",
  "date",
  "address",
  "contact",
  "single_choice",
  "multiple_choice",
  "dropdown",
  "picture_choice",
  "rating",
  "opinion_scale",
  "nps",
  "slider",
  "ranking",
  "matrix",
  "file_upload",
  "signature",
  // Phase 8 slice 5a: one box the visitor ticks to let the owner publish their answers as
  // a testimonial (Dandelion Testimonials, slice 5b). Its own type, so no other box (a
  // privacy policy, say) can count as that permission.
  "testimonial_consent",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Types that ask who someone is. An anonymous form cannot have them (settings.anonymous). */
const IDENTIFYING_TYPES: readonly QuestionType[] = [
  "contact",
  "email",
  "phone",
  "address",
  "signature",
];
export const identifies = (type: QuestionType): boolean => IDENTIFYING_TYPES.includes(type);

/** single: every question on one page; steps: one per screen; sections: pages of questions. */
export const LAYOUTS = ["single", "steps", "sections"] as const;
export type Layout = (typeof LAYOUTS)[number];

/**
 * Where a page's picture sits (Phase 10): stack, above the words; cover, a band across the top;
 * split, half the page; float, a smaller picture beside the words; wallpaper, behind them.
 */
export const PICTURE_LAYOUTS = ["stack", "cover", "split", "float", "wallpaper"] as const;
export type PictureLayout = (typeof PICTURE_LAYOUTS)[number];

export const ADDRESS_PARTS = ["line1", "line2", "city", "region", "postcode", "country"] as const;
export type AddressPart = (typeof ADDRESS_PARTS)[number];
export const CONTACT_PARTS = ["name", "email", "phone"] as const;
export type ContactPart = (typeof CONTACT_PARTS)[number];

/** Kinds of file an owner can allow. file-sniff.ts says which formats each kind takes. */
export const FILE_KINDS = ["image", "pdf", "document"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

/** The code that confirms an email (email-code.ts). */
export const EMAIL_CODE_DIGITS = 6;
export const UNCONFIRMED_MESSAGE = "Confirm this email to continue.";

/** What an empty answer box shows until the owner writes their own. */
export const PLACEHOLDERS = {
  short_text: "Type your answer here…",
  long_text: "Type your answer here…",
  email: "name@company.com",
  number: "Type a number",
} as const;

export const FORM_LIMITS = {
  questions: 100,
  options: 50,
  dropdownOptions: 250,
  rankingOptions: 15,
  matrixRows: 20,
  matrixColumns: 7,
  labelChars: 300,
  helpChars: 1_000,
  /** The thank-you email (Phase 10): its sender's name, subject, and text over all its lines. */
  thankYouSenderChars: 60,
  thankYouSubjectChars: 200,
  thankYouBodyChars: 5_000,
  thankYouLines: 100,
  optionChars: 200,
  shortAnswerChars: 500,
  longAnswerChars: 10_000,
  /** Each part of an address or contact answer. */
  partChars: 200,
  emailChars: 254,
  filesPerQuestion: 5,
  /** A drawn signature, saved as a PNG (DECISIONS, 2026-12-08, slice 6). */
  signatureBytes: 512 * 1024,
  /** A picture-choice image the owner uploads (DECISIONS, 2026-12-08, slice 6). */
  pictureBytes: 2 * 1024 * 1024,
  /** Whole definition as JSON, UTF-8. */
  definitionBytes: 256 * 1024,
  /** All answers of one submission as JSON, UTF-8. Files are counted separately. */
  answerBytes: 64 * 1024,
  /** Slider positions; keeps step arithmetic exact enough. */
  sliderSteps: 1_000,
  // Logic (DECISIONS, 2026-12-08, slice 2).
  /** Points for each of 50 answers (a rule each), and room for where they go. */
  rulesPerQuestion: 60,
  conditionsPerGroup: 10,
  calculationsPerRule: 10,
  variables: 20,
  endings: 10,
  hiddenFields: 20,
  sections: 20,
  /** Levels in one expression tree; a plain number or reference is one level. */
  expressionDepth: 8,
  /** Numbers, references and operators in one expression tree. */
  expressionNodes: 50,
  /** A hidden field's value from the link. */
  hiddenChars: 200,
  // Builder refresh (DECISIONS, 2026-12-12).
  /** A question's or an ending's button text. */
  buttonChars: 40,
  placeholderChars: 80,
  /** A number's or slider's unit: "kg", "people". */
  unitChars: 12,
  /** An ending's link or redirect. */
  urlChars: 2_000,
  /** "Close after a number of responses". */
  maxResponses: 1_000_000,
  /** Allowed sites for embedding (Phase 5 slice 1). */
  embedSites: 10,
  /** Link preview title, as search engines and chat apps show it. */
  previewTitleChars: 120,
  previewDescriptionChars: 300,
  /** A form's password (builder refresh); here so the builder can check it without Zod. */
  passwordMinChars: 4,
  passwordMaxChars: 100,
} as const;

/** Types whose answer can start with a value from the form's link ("Prefill from link"). */
export const PREFILL_TYPES = ["short_text", "long_text", "email", "phone", "number"] as const;
export type PrefillType = (typeof PREFILL_TYPES)[number];

/** The largest file any plan allows; the workspace's own plan is checked at publish. */
export const MAX_FILE_BYTES = Math.max(...Object.values(PLANS).map((p) => p.limits.fileBytes));

// Ids of questions, options, rows and columns. They become object keys in answers, so
// they start with a letter or digit (no `__proto__`) and may not be a name Object
// already has (`constructor`, `toString`): see isSafeId.
export const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function isSafeId(id: string): boolean {
  return ID_PATTERN.test(id) && !(id in Object.prototype);
}

/** E.164: plus, country code, at most 15 digits. */
export const PHONE_PATTERN = /^\+[1-9]\d{6,14}$/;

/** Drop the spaces, dots, dashes and brackets people type in phone numbers. */
export function compactPhone(value: string): string {
  return value.replace(/[\s.()-]/g, "");
}

/** What a rating is drawn with; stars when unset. */
export const RATING_ICONS = ["heart", "thumb"] as const;

/** The words under NPS's 0 and 10 until the owner writes their own. */
export const NPS_ENDS = ["Not likely", "Very likely"] as const;

// "Other" on a choice question. What was typed is kept in the answer itself, "other:Podcast", in
// an option id's place: no option id has a colon (ID_PATTERN). Logic calls the choice OTHER_ID,
// which no option can have either.
const OTHER = "other:";
export const OTHER_ID = "@other";
export const otherAnswer = (typed: string): string => OTHER + typed;
/** What was typed for "Other", or null when it is an option's id. */
export const otherText = (picked: string): string | null =>
  picked.startsWith(OTHER) ? picked.slice(OTHER.length) : null;

export const REQUIRED_MESSAGE = "This question needs an answer.";

/** True when n is a whole number, allowing for floating-point error (0.3 / 0.1). */
export function isWhole(n: number): boolean {
  return Math.abs(n - Math.round(n)) < 1e-9;
}

/** Size of a value as UTF-8 JSON; Infinity if it cannot be turned into JSON. */
export function jsonBytes(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    return json === undefined ? 0 : new TextEncoder().encode(json).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

/** The welcome page's id in the builder: no question or ending can have it (isSafeId). */
export const WELCOME_ID = "@welcome";

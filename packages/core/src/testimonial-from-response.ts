import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import { FORM_LIMITS } from "./form-rules.ts";
import {
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_ROLE_MAX,
  TESTIMONIAL_TEXT_MAX,
  type TestimonialContent,
  testimonialShape,
} from "./testimonial.ts";

// A Pitcher Forms response made into a testimonial (Phase 8 slice 5b). Only a response
// whose version asked the Testimonial permission question (slice 5a), with it ticked. The
// owner picks which answers are the words (one or several, each its own paragraph, in the
// form's order; owner, 2026-12-26), name, optional role and optional rating; each is used
// exactly as given (never edited), and the rating only from a 5-star rating question.
// Without one it has no stars, as a social post (owner, 2026-12-26).

export const RESPONSE_FIELDS = ["text", "name", "role", "rating"] as const;
export type ResponseField = (typeof RESPONSE_FIELDS)[number];

/** One answer that can fill a field: its question and the answer as it will be used. */
export type ResponseChoice = { questionId: string; label: string; value: string };

export type ResponseFields = {
  /** The version answered has a Testimonial permission question. */
  asked: boolean;
  /** One of them is ticked. */
  consented: boolean;
  choices: Record<ResponseField, ResponseChoice[]>;
  /** A clear best guess for a field, or none (the owner chooses). */
  guess: Partial<Record<Exclude<ResponseField, "text">, string>> & { text?: string[] };
};

// "Your name", or the common ways to ask without the word. "Who are you with?" asks a company.
const NAME_LABEL =
  /\bname\b|\bwho are you\W*$|\bwho(['’]s| is) this\W*$|\bwhat (should|can|do|may) (we|i) call you\b/i;
const NOT_A_PERSON = /\b(compan|business|organi[sz]ation|product|brand)/i;
const ROLE_LABEL = /\b(role|job|title|position|company)\b/i;

/** A text question that asks a person's name, going by its wording. */
export const asksName = (q: { type?: string; label: string }): boolean =>
  q.type === "short_text" && NAME_LABEL.test(q.label) && !NOT_A_PERSON.test(q.label);

const textOf = (v: unknown) => (typeof v === "string" ? v.trim() : "");

function choiceFor(q: Question, value: unknown, field: ResponseField): ResponseChoice | null {
  const choice = (v: string) => (v === "" ? null : { questionId: q.id, label: q.label, value: v });
  switch (field) {
    case "text":
      return q.type === "long_text" || q.type === "short_text" ? choice(textOf(value)) : null;
    case "name":
      if (q.type === "short_text") return choice(textOf(value));
      if (q.type === "contact" && typeof value === "object" && value !== null) {
        return choice(textOf((value as Record<string, unknown>).name));
      }
      return null;
    case "role":
      return q.type === "short_text" ? choice(textOf(value)) : null;
    case "rating":
      return q.type === "rating" &&
        q.scale === 5 &&
        Number.isInteger(value) &&
        typeof value === "number" &&
        value >= 1 &&
        value <= 5
        ? choice(String(value))
        : null;
  }
}

const only = (list: ResponseChoice[]) => (list.length === 1 ? list[0]?.questionId : undefined);

/** What a response offers for each field, its best guesses, and whether it gave permission. */
export function responseFields(
  def: FormDefinition,
  answers: Readonly<Record<string, unknown>>,
): ResponseFields {
  const asked = def.questions.some((q) => q.type === "testimonial_consent");
  const consented = def.questions.some(
    (q) => q.type === "testimonial_consent" && answers[q.id] === true,
  );
  const answered = def.questions.filter((q) => Object.hasOwn(answers, q.id));
  const choices = Object.fromEntries(
    RESPONSE_FIELDS.map((field) => [
      field,
      answered.flatMap((q) => choiceFor(q, answers[q.id], field) ?? []),
    ]),
  ) as Record<ResponseField, ResponseChoice[]>;
  const typeOf = (id: string) => def.questions.find((q) => q.id === id)?.type;
  const longTexts = choices.text.filter((c) => typeOf(c.questionId) === "long_text");
  const contacts = choices.name.filter((c) => typeOf(c.questionId) === "contact");
  const named = choices.name.find((c) => asksName({ type: typeOf(c.questionId), label: c.label }));
  const role = choices.role.find(
    (c) => ROLE_LABEL.test(c.label) && c.questionId !== named?.questionId,
  );
  const guess: ResponseFields["guess"] = {};
  const text = only(longTexts);
  const name = only(contacts) ?? named?.questionId;
  const rating = only(choices.rating);
  if (text) guess.text = [text];
  if (name) guess.name = name;
  if (role) guess.role = role.questionId;
  if (rating) guess.rating = rating;
  return { asked, consented, choices, guess };
}

const questionId = z.string().min(1).max(32);

/**
 * The owner's picks: question ids of the response's version, one or several for the words; no
 * role or no rating is "".
 */
export const ResponsePicks = z.object({
  formId: z.uuid(),
  responseId: z.uuid(),
  text: z.array(questionId).min(1).max(FORM_LIMITS.questions),
  name: questionId,
  role: z.union([questionId, z.literal("")]).default(""),
  rating: z.union([questionId, z.literal("")]).default(""),
});
export type ResponsePicks = z.infer<typeof ResponsePicks>;

export const FROM_RESPONSE_ERRORS = {
  notFound: "That response is no longer there. Reload the page.",
  noConsent: "They did not give permission to publish this as a testimonial.",
  spam: "A response marked as spam can't become a testimonial.",
  choose: "Choose their words and name from their answers.",
  stale: "Those answers are not in this response. Reload the page.",
  already: "This response is already a testimonial.",
} as const;

const LIMITS = {
  text: TESTIMONIAL_TEXT_MAX,
  name: TESTIMONIAL_NAME_MAX,
  role: TESTIMONIAL_ROLE_MAX,
};
const WHAT = { text: "a testimonial's words", name: "a name", role: "a role" };

const fields = testimonialShape({ rating: "rating", text: "text", name: "name", role: "role" });
const shape = z.object({ ...fields, rating: fields.rating.nullable() });

/** `rating` null: no stars. */
export type PickedTestimonial = Omit<TestimonialContent, "rating"> & { rating: number | null };

/**
 * The testimonial the picks make, or why not: each pick must be one of this response's
 * answers that fits (responseFields), and fit a testimonial's limits as given.
 */
export function testimonialFromPicks(
  def: FormDefinition,
  answers: Readonly<Record<string, unknown>>,
  picks: Pick<ResponsePicks, ResponseField>,
): { ok: true; content: PickedTestimonial } | { ok: false; message: string } {
  const { choices } = responseFields(def, answers);
  const words = choices.text.filter((c) => picks.text.includes(c.questionId));
  if (words.length === 0 || words.length < new Set(picks.text).size) {
    return { ok: false, message: FROM_RESPONSE_ERRORS.stale };
  }
  const found: Partial<Record<Exclude<ResponseField, "text">, ResponseChoice>> = {};
  for (const field of ["name", "role", "rating"] as const) {
    const id = picks[field];
    if (field !== "name" && id === "") continue;
    const choice = choices[field].find((c) => c.questionId === id);
    if (!choice) return { ok: false, message: FROM_RESPONSE_ERRORS.stale };
    found[field] = choice;
  }
  const parsed = shape.safeParse({
    rating: found.rating?.value ?? null,
    text: words.map((c) => c.value).join("\n\n"),
    name: found.name?.value,
    role: found.role?.value ?? "",
  });
  if (parsed.success) return { ok: true, content: parsed.data };
  const field = parsed.error.issues[0]?.message;
  if (field === "text" || field === "name" || field === "role") {
    const limit = LIMITS[field].toLocaleString("en-US");
    if (field === "text" && words.length > 1) {
      return {
        ok: false,
        message: `Together, those answers are longer than a testimonial's words can be (${limit} characters). Choose fewer.`,
      };
    }
    const label = (field === "text" ? words[0] : found[field])?.label ?? "";
    return {
      ok: false,
      message: `Their answer to “${label}” is longer than ${WHAT[field]} can be (${limit} characters).`,
    };
  }
  return { ok: false, message: FROM_RESPONSE_ERRORS.stale };
}

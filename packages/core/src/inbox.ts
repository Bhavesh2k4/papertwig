// The Pitcher Forms inbox (Phase 3 slice 8): what its URL may say, what its actions take,
// and how a stored answer reads to the owner. Answers were checked against their version
// when stored, but they are read back as unknown JSON: anything that does not match its
// question still shows, as plain text, rather than breaking the page.

import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import type { AddressPart, ContactPart } from "./form-rules.ts";

/** Responses on one page of the inbox. */
export const INBOX_PAGE_SIZE = 50;
/** Longest search; longer input is cut, not refused, so a pasted paragraph still searches. */
export const SEARCH_MAX = 200;
/** Columns of answers in the inbox table, after the date. */
export const INBOX_COLUMNS = 3;

export const INBOX_VIEWS = ["inbox", "spam"] as const;
export type InboxView = (typeof INBOX_VIEWS)[number];

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/**
 * The inbox page's search params. Anything unexpected falls back to the default (the
 * newest responses in the Inbox) instead of an error page: these come from links and
 * address bars. `before` is the id of the last response on the previous page.
 */
export const InboxQuery = z.object({
  view: z.preprocess(first, z.enum(INBOX_VIEWS).catch("inbox")),
  q: z.preprocess(
    first,
    z
      .string()
      .transform((s) => s.trim().slice(0, SEARCH_MAX))
      .catch(""),
  ),
  before: z.preprocess(first, z.uuid().optional().catch(undefined)),
});
export type InboxQuery = z.infer<typeof InboxQuery>;

export const RESPONSE_ACTIONS = ["delete", "spam", "restore"] as const;
export type ResponseAction = (typeof RESPONSE_ACTIONS)[number];

/** A bulk or single action on responses of one form. */
export const ResponsesInput = z.object({
  formId: z.uuid(),
  action: z.enum(RESPONSE_ACTIONS),
  ids: z
    .array(z.uuid())
    .min(1, "Select at least one response.")
    .max(INBOX_PAGE_SIZE, `Select ${INBOX_PAGE_SIZE} responses or fewer.`)
    .transform((ids) => [...new Set(ids)]),
});
export type ResponsesInput = z.infer<typeof ResponsesInput>;

export const RESPONSE_ERRORS = {
  notFound: "These responses are no longer there. Reload the page.",
  invalid: "Select at least one response.",
} as const;

/** What the owner sees after an action on `count` responses. */
export function actionMessage(action: ResponseAction, count: number): string {
  const n = count === 1 ? "1 response" : `${count} responses`;
  if (action === "delete") return `Deleted ${n}.`;
  if (action === "spam") return `Moved ${n} to Spam.`;
  return `Moved ${n} to the Inbox.`;
}

/** The questions shown as table columns: the first few of the form's live version. */
export function inboxColumns(def: FormDefinition | null): Question[] {
  return def ? def.questions.slice(0, INBOX_COLUMNS) : [];
}

export type AnswerView =
  | { kind: "text"; text: string }
  | { kind: "lines"; lines: { label: string; text: string }[] }
  | { kind: "files"; ids: string[] };

const ADDRESS_LABELS: Record<AddressPart, string> = {
  line1: "Address line 1",
  line2: "Address line 2",
  city: "City",
  region: "Region",
  postcode: "Postcode",
  country: "Country",
};
const CONTACT_LABELS: Record<ContactPart, string> = {
  name: "Name",
  email: "Email",
  phone: "Phone",
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");

/** Plain text of any value, for answers that do not match their question. */
function raw(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value) ?? "";
}

function labelOf(items: readonly { id: string; label: string }[], id: string): string {
  return items.find((i) => i.id === id)?.label ?? id;
}

function parts<K extends string>(
  value: unknown,
  order: readonly K[],
  labels: Record<K, string>,
): AnswerView {
  if (!isRecord(value)) return { kind: "text", text: raw(value) };
  const lines = order
    .filter((k) => Object.hasOwn(value, k))
    .map((k) => ({ label: labels[k], text: raw(value[k]) }));
  return { kind: "lines", lines };
}

/** How one stored answer reads to the owner. */
export function answerView(q: Question, value: unknown): AnswerView {
  switch (q.type) {
    case "single_choice":
    case "dropdown":
      return {
        kind: "text",
        text: typeof value === "string" ? labelOf(q.options, value) : raw(value),
      };
    case "picture_choice":
    case "multiple_choice":
      if (typeof value === "string") return { kind: "text", text: labelOf(q.options, value) };
      if (!isStrings(value)) return { kind: "text", text: raw(value) };
      return { kind: "text", text: value.map((id) => labelOf(q.options, id)).join(", ") };
    case "ranking":
      if (!isStrings(value)) return { kind: "text", text: raw(value) };
      return {
        kind: "text",
        text: value.map((id, i) => `${i + 1}. ${labelOf(q.options, id)}`).join(", "),
      };
    case "rating":
      return {
        kind: "text",
        text: typeof value === "number" ? `${value} of ${q.scale}` : raw(value),
      };
    case "matrix": {
      if (!isRecord(value)) return { kind: "text", text: raw(value) };
      const lines = q.rows
        .filter((r) => Object.hasOwn(value, r.id))
        .map((r) => {
          const cell = value[r.id];
          const ids = typeof cell === "string" ? [cell] : isStrings(cell) ? cell : null;
          const text = ids ? ids.map((id) => labelOf(q.columns, id)).join(", ") : raw(cell);
          return { label: r.label, text };
        });
      return { kind: "lines", lines };
    }
    case "address":
      return parts(value, Object.keys(ADDRESS_LABELS) as AddressPart[], ADDRESS_LABELS);
    case "contact":
      return parts(value, Object.keys(CONTACT_LABELS) as ContactPart[], CONTACT_LABELS);
    case "file_upload":
      return isStrings(value) ? { kind: "files", ids: value } : { kind: "text", text: raw(value) };
    case "signature":
      return typeof value === "string"
        ? { kind: "files", ids: [value] }
        : { kind: "text", text: raw(value) };
    case "testimonial_consent":
      return { kind: "text", text: value === true ? "Ticked" : raw(value) };
    default:
      return { kind: "text", text: raw(value) };
  }
}

/** One line for a table cell. Empty when the question was not answered. */
export function answerSummary(q: Question, value: unknown): string {
  if (value === undefined) return "";
  const view = answerView(q, value);
  if (view.kind === "text") return view.text;
  if (view.kind === "lines") return view.lines.map((l) => l.text).join(", ");
  if (q.type === "signature") return "Signed";
  return view.ids.length === 1 ? "1 file" : `${view.ids.length} files`;
}

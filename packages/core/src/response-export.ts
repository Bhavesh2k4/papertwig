// A form's responses as CSV (Phase 5 slice 3): which columns, and what each cell says.
// The cells are written by csv.ts (formulas escaped); the route streams them in batches.
//
// Columns: when it came, its id, then one per question of the live version in its order,
// then questions that only older versions asked (newest label first, marked "removed"),
// then hidden fields, then variables (a quiz score). A response answered on an old version fills the columns its answers
// match by question id, so renaming a question keeps its answers in one column.

import { type Cell, utcCell } from "./csv.ts";
import type { FormDefinition } from "./form.ts";
import type { Question } from "./form-questions.ts";
import { answerView } from "./inbox.ts";

export type ExportColumn =
  | { kind: "question"; question: Question; removed: boolean }
  | { kind: "hidden"; id: string }
  | { kind: "variable"; id: string };

/** One response as the export reads it. `files` names each of its uploads by id. */
export type ExportResponse = {
  id: string;
  createdAt: Date;
  answers: Record<string, unknown>;
  hidden: Record<string, unknown>;
  variables: Record<string, unknown>;
  files: ReadonlyMap<string, string>;
};

/**
 * The columns for responses answered on `versions`: the live version first, then the
 * others newest first. Each question, hidden field and variable appears once, where it first
 * appears.
 */
export function exportColumns(versions: readonly FormDefinition[]): ExportColumn[] {
  const seen = new Set<string>();
  const questions: ExportColumn[] = [];
  const hidden: ExportColumn[] = [];
  const variables = new Set<string>();
  versions.forEach((def, i) => {
    for (const question of def.questions) {
      if (seen.has(question.id)) continue;
      seen.add(question.id);
      questions.push({ kind: "question", question, removed: i > 0 });
    }
    for (const h of def.hiddenFields ?? []) {
      if (seen.has(h.id)) continue;
      seen.add(h.id);
      hidden.push({ kind: "hidden", id: h.id });
    }
    for (const v of def.variables ?? []) variables.add(v.id);
  });
  return [
    ...questions,
    ...hidden,
    ...[...variables].map((id): ExportColumn => ({ kind: "variable", id })),
  ];
}

export function exportHeader(columns: readonly ExportColumn[]): Cell[] {
  return [
    "Submitted (UTC)",
    "Response ID",
    ...columns.map((c) =>
      c.kind !== "question" ? c.id : c.removed ? `${c.question.label} (removed)` : c.question.label,
    ),
  ];
}

export function exportRow(columns: readonly ExportColumn[], r: ExportResponse): Cell[] {
  return [
    utcCell(r.createdAt),
    r.id,
    ...columns.map((c) => {
      if (c.kind === "question") return answerCell(c.question, r.answers[c.question.id], r.files);
      if (c.kind === "hidden") return text(r.hidden[c.id]);
      const n = r.variables[c.id];
      return typeof n === "number" ? n : ""; // empty on responses from before they were kept
    }),
  ];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : value === undefined ? "" : String(value);
}

/**
 * The whole answer, as the response's own page shows it: labels for choices, "Part: text"
 * for an address, contact or matrix, file names for uploads. Empty when not answered.
 */
export function answerCell(
  q: Question,
  value: unknown,
  files: ReadonlyMap<string, string>,
): string {
  if (value === undefined) return "";
  // Without its unit, so a spreadsheet can add it up.
  if (typeof value === "number" && (q.type === "number" || q.type === "slider"))
    return String(value);
  const view = answerView(q, value);
  if (view.kind === "text") return view.text;
  if (view.kind === "lines") return view.lines.map((l) => `${l.label}: ${l.text}`).join("; ");
  if (q.type === "signature") return "Signed";
  return view.ids.map((id) => files.get(id) ?? "(file removed)").join(", ");
}

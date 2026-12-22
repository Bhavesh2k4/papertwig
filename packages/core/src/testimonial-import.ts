import Papa from "papaparse";
import { z } from "zod";
import {
  ADD_TESTIMONIAL_ERRORS,
  permissionTick,
  type TestimonialContent,
  testimonialShape,
} from "./testimonial.ts";

// Dandelion Testimonials, Phase 8 slice 2: a CSV of testimonials the owner already has,
// imported in one go with their permission tick. Only the dashboard imports this (papaparse
// stays out of the pages and jobs Workers). The file is UTF-8 with a first row naming the
// columns, in any case and order: name, text and rating, and role if there is one; others
// are ignored. papaparse finds the delimiter (commas, or semicolons from a European Excel)
// and reads quoted cells across lines. Every row is checked as a dashboard add is; one bad
// row and nothing is stored, with each problem named by its spreadsheet row. No photos and
// no links: nothing in the file is ever fetched.

/** A larger file than this is refused before it is read. */
export const IMPORT_MAX_BYTES = 2 * 2 ** 20;
/** The most rows one import takes (the plan's cap may allow fewer). */
export const IMPORT_MAX_ROWS = 1000;
/** The multipart body: the file and the few fields around it. */
export const IMPORT_BODY_BYTES = IMPORT_MAX_BYTES + 16 * 1024;
/** The most row problems listed; a count says how many more there are. */
export const IMPORT_PROBLEMS_SHOWN = 20;

const IMPORT_COLUMNS = ["name", "text", "rating", "role"] as const;
const REQUIRED = ["name", "text", "rating"] as const;
type Column = (typeof IMPORT_COLUMNS)[number];

export const IMPORT_ERRORS = {
  file: "Choose a CSV file to import.",
  tooBig: `The file can be up to ${IMPORT_MAX_BYTES / 2 ** 20} MB.`,
  encoding:
    "The file is not UTF-8 text. In your spreadsheet, save it as “CSV UTF-8” and try again.",
  empty: "The file has no testimonials under its first row.",
  tooMany: `One import takes up to ${IMPORT_MAX_ROWS.toLocaleString("en-US")} testimonials. Split the file and import each part.`,
  rows: "Nothing was imported. Fix these rows and try again:",
  /** A rating must be the digit itself: no "4.5", no stars, no "0x5" read as 5. */
  rating: ADD_TESTIMONIAL_ERRORS.rating,
} as const;

export const missingColumnsMessage = (missing: readonly string[]) =>
  `The first row must name the columns name, text and rating (role is optional). Missing: ${missing.join(", ")}.`;
export const repeatedColumnMessage = (column: string) =>
  `The first row names the column “${column}” twice.`;

/** One row: the same checks as a dashboard add, with a rating of exactly 1 to 5. */
const ImportRow = z.object({
  ...testimonialShape(ADD_TESTIMONIAL_ERRORS),
  rating: z
    .string()
    .trim()
    .regex(/^[1-5]$/, IMPORT_ERRORS.rating)
    .transform(Number),
});

/** The fields sent beside the file: the permission tick and the import's own key. */
export const ImportTestimonialFields = z.object({
  permission: permissionTick,
  /** Made once per import: the same file sent twice is stored once. */
  importKey: z.uuid(ADD_TESTIMONIAL_ERRORS.badRequest),
});

export type ImportResult =
  | { ok: true; rows: TestimonialContent[] }
  /** `problems`: "Row 4: …", by spreadsheet row (the column names are row 1). */
  | { ok: false; message: string; problems?: string[] };

export type ImportTestimonialsResponse =
  | { ok: true; stored: number }
  | { ok: false; message: string; problems?: string[] };

/** The file's testimonials, or why none can be imported. */
export function parseTestimonialCsv(bytes: Uint8Array): ImportResult {
  if (bytes.byteLength > IMPORT_MAX_BYTES) return { ok: false, message: IMPORT_ERRORS.tooBig };
  let csv: string;
  try {
    // fatal: a file in a legacy code page fails rather than filling with U+FFFD. The byte
    // order mark Excel writes is dropped.
    csv = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, message: IMPORT_ERRORS.encoding };
  }
  // No header mode: cells are kept as text, rows keep their places (a blank row still
  // counts, so numbers match the spreadsheet's), and repeated names can be caught.
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: false });
  const [head = [], ...body] = parsed.data;
  const columns = columnsOf(head);
  if (!columns.ok) return { ok: false, message: columns.message };

  const records = body
    .map((cells, i) => ({ cells, row: i + 2 }))
    .filter(({ cells }) => cells.some((c) => c.trim() !== ""));
  if (records.length === 0) return { ok: false, message: IMPORT_ERRORS.empty };
  if (records.length > IMPORT_MAX_ROWS) return { ok: false, message: IMPORT_ERRORS.tooMany };

  const problems: string[] = [];
  // Quote errors name the record (0 is the first row): the cells after it may be shifted.
  for (const e of parsed.errors) {
    if (e.type === "Quotes" && e.row !== undefined) {
      problems.push(`Row ${e.row + 1}: a quoted cell is not closed.`);
    }
  }
  const rows: TestimonialContent[] = [];
  for (const { cells, row } of records) {
    const cell = (c: Column) => {
      const at = columns.at.get(c);
      return at === undefined ? "" : (cells[at] ?? "");
    };
    const checked = ImportRow.safeParse({
      name: cell("name"),
      text: cell("text"),
      rating: cell("rating"),
      role: cell("role"),
    });
    if (checked.success) rows.push(checked.data);
    else {
      const messages = [...new Set(checked.error.issues.map((i) => i.message))];
      problems.push(`Row ${row}: ${messages.join(" ")}`);
    }
  }
  if (problems.length === 0) return { ok: true, rows };
  const shown = problems.slice(0, IMPORT_PROBLEMS_SHOWN);
  const more = problems.length - shown.length;
  if (more > 0) shown.push(`And ${more.toLocaleString("en-US")} more rows.`);
  return { ok: false, message: IMPORT_ERRORS.rows, problems: shown };
}

/** Where each known column is, from the first row (case and spaces ignored). */
function columnsOf(
  head: string[],
): { ok: true; at: Map<Column, number> } | { ok: false; message: string } {
  const at = new Map<Column, number>();
  for (const [i, raw] of head.entries()) {
    const name = raw.trim().toLowerCase();
    const column = IMPORT_COLUMNS.find((c) => c === name);
    if (!column) continue;
    if (at.has(column)) return { ok: false, message: repeatedColumnMessage(column) };
    at.set(column, i);
  }
  const missing = REQUIRED.filter((c) => !at.has(c));
  return missing.length > 0
    ? { ok: false, message: missingColumnsMessage(missing) }
    : { ok: true, at };
}

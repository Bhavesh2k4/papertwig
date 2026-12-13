// CSV for the dashboard's exports (waitlist, Phase 4 slice 6; responses, Phase 5 slice 3).
// Every cell is written by papaparse; a cell that a spreadsheet could read as a formula
// gets a leading apostrophe. Exports stream in batches, so a file is the byte order mark,
// then `csvLines` of the header, then `csvLines` of each batch. Only the dashboard imports
// this (papaparse stays out of the pages and jobs Workers).

import Papa from "papaparse";

/**
 * Starts that a spreadsheet may run as a formula. papaparse's own rule (`^[=+\-@\t\r].*$`)
 * misses a value with a line break after the sign, as `.` stops at line breaks (DECISIONS,
 * Phase 2 slice 5), so only the first character is tested.
 */
export const FORMULA_START = /^[=+\-@\t\r]/;

/** Starts a file, so Excel reads it as UTF-8. */
export const BOM = "﻿";

export type Cell = string | number;

/** Rows read from the database per piece of a streamed export. */
export const EXPORT_BATCH_SIZE = 500;

/** Rows as CSV text, each ending in CRLF (RFC 4180). Empty for no rows. */
export function csvLines(rows: Cell[][]): string {
  if (rows.length === 0) return "";
  return `${Papa.unparse(rows, { escapeFormulae: FORMULA_START, newline: "\r\n" })}\r\n`;
}

/** `2026-12-13 09:05:00`, in UTC: a form spreadsheets read as a date and time. */
export function utcCell(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

/** `responses-contact-2026-12-13.csv`; a form slug is lower-case letters, digits and dashes. */
export function exportFileName(kind: "responses" | "waitlist", formSlug: string, now: Date) {
  return `${kind}-${formSlug}-${now.toISOString().slice(0, 10)}.csv`;
}

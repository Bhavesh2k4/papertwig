// The owner's view of a waitlist (Phase 4 slice 6; ARCHITECTURE.md, Waitlist owner view):
// what its URL and its Remove action take, and the CSV export. Every cell of the CSV is
// written by papaparse; a cell that a spreadsheet could read as a formula gets a leading
// apostrophe. Only the dashboard imports this (papaparse stays out of the pages Worker).

import Papa from "papaparse";
import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import { answerSummary } from "./inbox.ts";
import { waitlistEmailQuestion } from "./waitlist.ts";

/** Entries on one page of the owner's list. */
export const WAITLIST_PAGE_SIZE = 50;
/** People on the referral leaderboard. */
export const LEADERBOARD_SIZE = 10;
/** The largest join number (a Postgres integer). */
const SEQ_MAX = 2_147_483_647;

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/**
 * The list page's search params. `after` is the join number of the last entry on the
 * previous page; anything else falls back to the first page (links and address bars).
 */
export const WaitlistQuery = z.object({
  after: z.preprocess(
    first,
    z.coerce.number().int().min(1).max(SEQ_MAX).optional().catch(undefined),
  ),
});
export type WaitlistQuery = z.infer<typeof WaitlistQuery>;

/** Remove one entry (and the response it came from) from a waitlist form. */
export const RemoveEntryInput = z.object({ formId: z.uuid(), entryId: z.uuid() });
export type RemoveEntryInput = z.infer<typeof RemoveEntryInput>;

export const REMOVE_ERRORS = {
  notFound: "This person is no longer on the list. Reload the page.",
} as const;

/**
 * Starts that a spreadsheet may run as a formula. papaparse's own rule (`^[=+\-@\t\r].*$`)
 * misses a value with a line break after the sign, as `.` stops at line breaks (DECISIONS,
 * Phase 2 slice 5), so only the first character is tested.
 */
export const FORMULA_START = /^[=+\-@\t\r]/;

/** One row of the export. Emails are the stored (trimmed, lower case) addresses. */
export type ExportEntry = {
  email: string;
  verifiedAt: Date | null;
  /** Null until confirmed and placed by the positions job. */
  position: number | null;
  joinedAt: Date;
  refCode: string;
  /** The email of the person whose link they joined through, if that person is still listed. */
  referredBy: string | null;
  counted: number;
  pending: number;
  answers: Record<string, unknown>;
};

/** `2026-12-13 09:05:00`, in UTC: a form spreadsheets read as a date and time. */
const utc = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");

/**
 * The waitlist as CSV: the entry's own columns, then one per question of `def` (the live
 * version, or the draft before the first publish) except the waitlist's email question,
 * which is the Email column. Starts with a byte order mark so Excel reads it as UTF-8;
 * CRLF line ends, as RFC 4180 says.
 */
export function waitlistCsv(entries: ExportEntry[], def: FormDefinition | null): string {
  const email = def ? waitlistEmailQuestion(def) : undefined;
  const questions = def ? def.questions.filter((q) => q.id !== email?.id) : [];
  const header = [
    "Email",
    "Status",
    "Place",
    "Joined (UTC)",
    "Confirmed (UTC)",
    "Ref code",
    "Referred by",
    "Referrals counted",
    "Referrals to confirm",
    ...questions.map((q) => q.label),
  ];
  const rows = entries.map((e) => [
    e.email,
    e.verifiedAt ? "Confirmed" : "To confirm",
    e.position ?? "",
    utc(e.joinedAt),
    e.verifiedAt ? utc(e.verifiedAt) : "",
    e.refCode,
    e.referredBy ?? "",
    e.counted,
    e.pending,
    ...questions.map((q) => answerSummary(q, e.answers[q.id])),
  ]);
  const csv = Papa.unparse([header, ...rows], { escapeFormulae: FORMULA_START, newline: "\r\n" });
  return `﻿${csv}\r\n`;
}

/** `waitlist-launch-2026-12-13.csv`; a form slug is lower-case letters, digits and dashes. */
export function waitlistFileName(formSlug: string, now: Date): string {
  return `waitlist-${formSlug}-${now.toISOString().slice(0, 10)}.csv`;
}

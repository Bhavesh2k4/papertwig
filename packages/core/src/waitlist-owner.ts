// The owner's view of a waitlist (Phase 4 slice 6; ARCHITECTURE.md, Waitlist owner view):
// what its URL and its Remove action take, and the CSV export's columns (csv.ts writes the
// cells). Only the dashboard imports this.

import { z } from "zod";
import { type Cell, utcCell } from "./csv.ts";
import type { FormDefinition } from "./form.ts";
import { answerSummary, SEARCH_MAX } from "./inbox.ts";
import { waitlistEmailQuestion } from "./waitlist.ts";
import { WAITLIST_ORDERS } from "./waitlist-position.ts";

/** Entries on one page of the owner's list. */
export const WAITLIST_PAGE_SIZE = 25;
/** How many of the people someone invited are listed, before "and 3 more". */
export const FRIENDS_SHOWN = 20;
/** The largest join number (a Postgres integer). */
const SEQ_MAX = 2_147_483_647;
const PAGE_MAX = 1_000_000;

const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/**
 * The list page's search params. `page` counts from 1; anything else falls back to the first
 * page (links and address bars).
 */
export const WaitlistQuery = z.object({
  page: z.preprocess(first, z.coerce.number().int().min(1).max(PAGE_MAX).catch(1)),
  /** Part of an email. */
  q: z.preprocess(
    first,
    z
      .string()
      .catch("")
      .transform((s) => s.trim().slice(0, SEARCH_MAX)),
  ),
});
export type WaitlistQuery = z.infer<typeof WaitlistQuery>;

/**
 * Remove one entry (and the response it came from) from a waitlist form. `friendsUpTo` also
 * removes the people who joined through their link, up to this join number: the last one the
 * owner was shown, so nobody who joined since goes with them.
 */
export const RemoveEntryInput = z.object({
  formId: z.uuid(),
  entryId: z.uuid(),
  friendsUpTo: z.coerce.number().int().min(1).max(SEQ_MAX).optional(),
});
export type RemoveEntryInput = z.infer<typeof RemoveEntryInput>;

export const WaitlistOrderInput = z.object({
  formId: z.uuid(),
  order: z.enum(WAITLIST_ORDERS),
});

export const REMOVE_ERRORS = {
  notFound: "This person is no longer on the list. Reload the page.",
} as const;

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

/**
 * The waitlist's CSV columns: the entry's own, then one per question of `def` (the live
 * version, or the draft before the first publish) except the waitlist's email question,
 * which is the Email column. Cells are written by csv.ts, formulas escaped.
 */
export function waitlistTable(def: FormDefinition | null): {
  header: Cell[];
  row: (e: ExportEntry) => Cell[];
} {
  const email = def ? waitlistEmailQuestion(def) : undefined;
  const questions = def ? def.questions.filter((q) => q.id !== email?.id) : [];
  return {
    header: [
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
    ],
    row: (e) => [
      e.email,
      e.verifiedAt ? "Confirmed" : "To confirm",
      e.position ?? "",
      utcCell(e.joinedAt),
      e.verifiedAt ? utcCell(e.verifiedAt) : "",
      e.refCode,
      e.referredBy ?? "",
      e.counted,
      e.pending,
      ...questions.map((q) => answerSummary(q, e.answers[q.id])),
    ],
  };
}

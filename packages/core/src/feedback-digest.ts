import { z } from "zod";

// The board's weekly email to the people who follow its ideas (Phase 7 slice 8; DECISIONS
// 2026-12-22): on paid plans, switched on per board. On Mondays the 08:00 UTC trigger
// (RESPONSE_DIGEST_CRON, no cron of its own) queues one `board.digest` job per board with it
// on. Each covers the seven days before that Monday, 00:00 UTC: changelog posts first
// published then, and the ideas a person follows that moved to Planned, In progress or
// Shipped then. Someone with neither gets nothing.

/** People per job: one Resend batch call (its limit is 100). */
export const DIGEST_BATCH = 100;

/** Posts named in one email; any more are "and N more". */
export const DIGEST_POSTS_NAMED = 5;

/** Ideas named in one email; any more are "and N more". */
export const DIGEST_IDEAS_NAMED = 10;

/** The statuses a digest reports a move to. */
export const DIGEST_STATUSES = ["planned", "in_progress", "shipped"] as const;
export type DigestStatus = (typeof DIGEST_STATUSES)[number];

/** Payload of `board.digest`: the board, and the Monday (UTC) its week ends on. */
export const BoardDigestPayload = z.object({ boardId: z.uuid(), week: z.iso.date() });
export type BoardDigestPayload = z.infer<typeof BoardDigestPayload>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday a run on `at` sends for (`2026-12-28`), or null on any other day (UTC). */
export function digestWeekOf(at: Date): string | null {
  return at.getUTCDay() === 1 ? at.toISOString().slice(0, 10) : null;
}

/** The seven days a week's digest covers: from the Monday before, to that Monday (00:00 UTC). */
export function digestWindow(week: string): { from: Date; to: Date } {
  const to = new Date(`${week}T00:00:00.000Z`);
  return { from: new Date(to.getTime() - 7 * DAY_MS), to };
}

/** The next run after `now`: Monday 08:00 UTC, today's if it hasn't passed. */
export function nextDigestAt(now: Date): Date {
  const at = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 8, 0, 0, 0),
  );
  const days = (1 - at.getUTCDay() + 7) % 7;
  const next = new Date(at.getTime() + days * DAY_MS);
  return next.getTime() > now.getTime() ? next : new Date(next.getTime() + 7 * DAY_MS);
}

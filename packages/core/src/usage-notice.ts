import { z } from "zod";
import { PERIOD_PATTERN, type PlanKey } from "./plans.ts";

// Views past the plan's allowance (Phase 6 slice 4b; DECISIONS 2026-12-17). Pages are never
// blocked: past 80% and again past 100% of the month's views, the dashboard shows a banner
// and the workspace's owners get one email. The month's views are the sum of its rows in
// stats_daily (the hourly rollup), so they are approximate, as Form › Analytics says.

export const NOTICE_LEVELS = [80, 100] as const;
export type NoticeLevel = (typeof NOTICE_LEVELS)[number];

/** The highest level `used` has reached of `limit`, or null below 80%. */
export function noticeLevel(used: number, limit: number): NoticeLevel | null {
  if (limit <= 0) return null;
  if (used >= limit) return 100;
  if (used * 100 >= limit * 80) return 80;
  return null;
}

/** The first day of a period ("2026-12") and of the month after, as YYYY-MM-DD (UTC). */
export function periodDays(period: string): { from: string; until: string } {
  const [year, month] = period.split("-").map(Number);
  if (!PERIOD_PATTERN.test(period) || year === undefined || month === undefined) {
    throw new Error("bad period");
  }
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return { from: `${period}-01`, until: `${next}-01` };
}

/**
 * The outbox id of a workspace's notice for a month and level (or our own alert, below):
 * always the same, so inserting it a second time does nothing and each notice is sent once
 * (a UUID v8 made from SHA-256).
 */
export async function noticeJobId(
  accountWorkspaceId: string,
  period: string,
  level: NoticeLevel | "alert" | `responses/${PlanKey}/${ResponsesNoticeLevel}`,
): Promise<string> {
  const text = `usage.views_notice/${accountWorkspaceId}/${period}/${level}`;
  const hash = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
  );
  const b = hash.slice(0, 16);
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x80; // version 8
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80; // RFC 9562 variant
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** 80% and 100% of the month's responses, and forms closed by too many extra ones. */
export type ResponsesNoticeLevel = NoticeLevel | "stopped";

// Payload of `usage.responses_notice` (Phase 9 slice 5): the numbers when it was queued.
export const ResponsesNoticePayload = z.object({
  level: z.union([z.literal(80), z.literal(100), z.literal("stopped")]),
  used: z.int().min(0),
  limit: z.int().min(1),
  /** Past the limit: locked, over all months; on the largest plan this month's, not locked. */
  extra: z.int().min(0),
});
export type ResponsesNoticePayload = z.infer<typeof ResponsesNoticePayload>;

// Payload of `usage.views_notice`: the numbers when it was queued, for the email.
export const ViewsNoticePayload = z.object({
  period: z.string().regex(PERIOD_PATTERN),
  level: z.union([z.literal(80), z.literal(100)]),
  used: z.int().min(0),
  limit: z.int().min(1),
});
export type ViewsNoticePayload = z.infer<typeof ViewsNoticePayload>;

// Payload of `usage.views_alert` (Phase 9 slice 5): an account past VIEWS_ALERT_TIMES its
// views, one email a month to us, not to the customer. Pages stay up; we decide what to do.
export const ViewsAlertPayload = ViewsNoticePayload.omit({ level: true });
export type ViewsAlertPayload = z.infer<typeof ViewsAlertPayload>;

import { describe, expect, it } from "vitest";
import { OutboxMessage } from "./outbox.ts";
import {
  noticeJobId,
  noticeLevel,
  periodDays,
  ResponsesNoticePayload,
  ViewsAlertPayload,
  ViewsNoticePayload,
} from "./usage-notice.ts";

describe("views notices (slice 4b)", () => {
  it("reach 80% and 100% of the plan's views, never below", () => {
    expect(noticeLevel(39_999, 50_000)).toBeNull();
    expect(noticeLevel(40_000, 50_000)).toBe(80);
    expect(noticeLevel(49_999, 50_000)).toBe(80);
    expect(noticeLevel(50_000, 50_000)).toBe(100);
    expect(noticeLevel(9_000_000, 50_000)).toBe(100);
    expect(noticeLevel(5, 0)).toBeNull();
  });

  it("know a period's first day and the next month's", () => {
    expect(periodDays("2026-12")).toEqual({ from: "2026-12-01", until: "2027-01-01" });
    expect(periodDays("2027-02")).toEqual({ from: "2027-02-01", until: "2027-03-01" });
    expect(() => periodDays("2026-13")).toThrow();
  });

  it("have one fixed job id per workspace, period and level, valid for the queue", async () => {
    const id = await noticeJobId("ws_1", "2026-12", 80);
    expect(await noticeJobId("ws_1", "2026-12", 80)).toBe(id);
    expect(await noticeJobId("ws_1", "2026-12", 100)).not.toBe(id);
    expect(await noticeJobId("ws_1", "2027-01", 80)).not.toBe(id);
    expect(await noticeJobId("ws_2", "2026-12", 80)).not.toBe(id);
    expect(await noticeJobId("ws_1", "2026-12", "alert")).not.toBe(id);
    const responses = await noticeJobId("ws_1", "2026-12", "responses/free/80");
    expect(responses).not.toBe(id);
    expect(await noticeJobId("ws_1", "2026-12", "responses/starter/80")).not.toBe(responses);
    expect(await noticeJobId("ws_1", "2026-12", "responses/free/stopped")).not.toBe(responses);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(OutboxMessage.safeParse({ id }).success).toBe(true);
  });

  it("carry only the level, period and numbers", () => {
    const ok = { period: "2026-12", level: 80, used: 1, limit: 2 };
    expect(ViewsNoticePayload.safeParse(ok).success).toBe(true);
    expect(ViewsNoticePayload.safeParse({ ...ok, level: 90 }).success).toBe(false);
    expect(ViewsNoticePayload.safeParse({ ...ok, period: "12/2026" }).success).toBe(false);
    const responses = { level: "stopped", used: 1, limit: 2, locked: 3 };
    expect(ResponsesNoticePayload.parse(responses)).toEqual(responses);
    expect(ResponsesNoticePayload.safeParse({ ...responses, level: "full" }).success).toBe(false);
    const { level: _, ...alert } = ok;
    expect(ViewsAlertPayload.parse(ok)).toEqual(alert);
    expect(ViewsAlertPayload.safeParse({ ...alert, limit: 0 }).success).toBe(false);
  });
});

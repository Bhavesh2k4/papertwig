import { afterEach, describe, expect, test, vi } from "vitest";
import { formatLog, log } from "./log.ts";

afterEach(() => vi.restoreAllMocks());

describe("formatLog", () => {
  test("writes one line of JSON with level, event and fields", () => {
    const line = formatLog("info", "health.ok", { requestId: "abc", ms: 3, cold: false });
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toEqual({
      level: "info",
      event: "health.ok",
      requestId: "abc",
      ms: 3,
      cold: false,
    });
  });

  test("redacts sensitive keys in any case", () => {
    const parsed = JSON.parse(
      formatLog("info", "x", {
        email: "a@example.com",
        userEmail: "a@example.com",
        TOKEN: "t",
        apiSecret: "s",
        password: "p",
        Cookie: "c",
        authorization: "Bearer x",
        answers: "my answer",
      }),
    );
    for (const value of Object.values(parsed).slice(2)) expect(value).toBe("[redacted]");
    expect(JSON.stringify(parsed)).not.toMatch(/example\.com|Bearer|my answer/);
  });

  test("cuts long strings", () => {
    const parsed = JSON.parse(formatLog("info", "x", { note: "a".repeat(5000) }));
    expect(parsed.note).toHaveLength(201);
  });

  test("newlines and quotes in values cannot add lines or fields", () => {
    const line = formatLog("warn", "x", { note: 'a\n{"level":"info","forged":true}' });
    expect(line.split("\n")).toHaveLength(1);
    expect(JSON.parse(line)).not.toHaveProperty("forged");
  });

  test("fields cannot overwrite level or event, and undefined is dropped", () => {
    const parsed = JSON.parse(
      formatLog("error", "real", { level: "info", event: "fake", x: undefined }),
    );
    expect(parsed).toEqual({ level: "error", event: "real" });
  });
});

describe("log", () => {
  test("routes each level to its console method", () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    log.info("a");
    log.warn("b");
    log.error("c");
    expect(JSON.parse(info.mock.calls[0]?.[0]).event).toBe("a");
    expect(JSON.parse(warn.mock.calls[0]?.[0]).level).toBe("warn");
    expect(JSON.parse(error.mock.calls[0]?.[0]).level).toBe("error");
  });
});

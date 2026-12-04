import { afterEach, describe, expect, test, vi } from "vitest";
import { logRequestError } from "./request-error.ts";

afterEach(() => vi.restoreAllMocks());

function captured(): Record<string, unknown> {
  const spy = vi.mocked(console.error);
  expect(spy).toHaveBeenCalledTimes(1);
  return JSON.parse(String(spy.mock.calls[0]?.[0]));
}

describe("logRequestError", () => {
  test("logs request ID, route, error name and digest, never message or stack", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new TypeError("leaked a@example.com SECRET-MARKER"), {
      digest: "12345",
    });
    logRequestError(
      error,
      {
        method: "GET",
        headers: { "cf-ray": "8f1a2b3c4d5e6f70-MRS", cookie: "session=abc" },
      },
      { routePath: "/dev/error", routeType: "render" },
    );
    const line = captured();
    expect(line).toEqual({
      level: "error",
      event: "request.error",
      requestId: "8f1a2b3c4d5e6f70-MRS",
      method: "GET",
      route: "/dev/error",
      routeType: "render",
      error: "TypeError",
      digest: "12345",
    });
    expect(JSON.stringify(line)).not.toMatch(/SECRET-MARKER|example\.com|session=|at /);
  });

  test("never logs a client-sent x-request-id or a malformed cf-ray", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    logRequestError(
      new Error("x"),
      { method: "GET", headers: { "x-request-id": "forged", "cf-ray": "forged-too" } },
      { routePath: "/", routeType: "render" },
    );
    expect(captured()).not.toHaveProperty("requestId");
  });

  test("copes with thrown non-errors and a missing request ID", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    logRequestError(
      "boom",
      { method: "POST", headers: {} },
      { routePath: "/", routeType: "action" },
    );
    const line = captured();
    expect(line.error).toBe("string");
    expect(line).not.toHaveProperty("requestId");
    expect(line).not.toHaveProperty("digest");
  });
});

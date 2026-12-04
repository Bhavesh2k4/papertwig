import { describe, expect, test } from "vitest";
import { requestId } from "./request-id.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("requestId", () => {
  test("uses cf-ray as a Worker receives it (no data centre suffix)", () => {
    // Seen on preview: the Worker got `a64c5d66ec4ce244`; the response said `…-MRS`.
    const headers = new Headers({ "cf-ray": "a64c5d66ec4ce244" });
    expect(requestId(headers)).toBe("a64c5d66ec4ce244");
  });

  test("also accepts cf-ray with a data centre suffix", () => {
    const headers = new Headers({ "cf-ray": "8f1a2b3c4d5e6f70-MRS" });
    expect(requestId(headers)).toBe("8f1a2b3c4d5e6f70-MRS");
  });

  test("falls back to a random UUID without cf-ray", () => {
    const first = requestId(new Headers());
    expect(first).toMatch(UUID);
    expect(requestId(new Headers())).not.toBe(first);
  });

  test("rejects a malformed or oversized cf-ray", () => {
    for (const ray of [
      "",
      "not-a-ray",
      "8f1a2b3c4d5e6f7",
      "8F1A2B3C4D5E6F70",
      "8f1a2b3c4d5e6f70-",
      "8f1a2b3c4d5e6f70-MRS fake",
      `8f1a2b3c4d5e6f70-MRS${"x".repeat(500)}`,
      '8f1a2b3c4d5e6f70-MRS"}',
    ]) {
      expect(requestId(new Headers({ "cf-ray": ray }))).toMatch(UUID);
    }
  });

  test("ignores a request ID sent by the client", () => {
    const headers = new Headers({ "x-request-id": "attacker-chosen" });
    expect(requestId(headers)).toMatch(UUID);
  });
});

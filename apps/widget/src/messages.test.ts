import { describe, expect, it } from "vitest";
import { closeMessage, fromFrame, heightMessage, MAX_HEIGHT, parseMessage } from "./messages.ts";

const ORIGIN = "https://acme.papertwig.link";
const frameWindow = { name: "our frame" };
const frame = { contentWindow: frameWindow };

describe("parseMessage", () => {
  it("reads the two messages the form sends", () => {
    expect(parseMessage(heightMessage(612.2))).toEqual({
      papertwig: 1,
      type: "height",
      height: 613,
    });
    expect(parseMessage(closeMessage())).toEqual({ papertwig: 1, type: "close" });
    expect(parseMessage({ papertwig: 1, type: "height", height: 0 })?.type).toBe("height");
    expect(parseMessage({ papertwig: 1, type: "height", height: MAX_HEIGHT })?.type).toBe("height");
  });

  it("caps a very tall page, which then scrolls in its frame", () => {
    expect(parseMessage(heightMessage(MAX_HEIGHT + 500))).toEqual(heightMessage(MAX_HEIGHT));
  });

  it("refuses anything else", () => {
    for (const data of [
      null,
      undefined,
      "height",
      612,
      [],
      {},
      { type: "height", height: 100 },
      { papertwig: "1", type: "height", height: 100 },
      { papertwig: 2, type: "height", height: 100 },
      { papertwig: 1, type: "navigate", url: "https://evil.example" },
      { papertwig: 1, type: "height" },
      { papertwig: 1, type: "height", height: "100" },
      { papertwig: 1, type: "height", height: -1 },
      { papertwig: 1, type: "height", height: MAX_HEIGHT + 1 },
      { papertwig: 1, type: "height", height: Number.NaN },
      { papertwig: 1, type: "height", height: Number.POSITIVE_INFINITY },
    ]) {
      expect(parseMessage(data), JSON.stringify(data)).toBeNull();
    }
  });

  it("keeps only the known fields", () => {
    expect(parseMessage({ papertwig: 1, type: "close", extra: "<script>" })).toEqual({
      papertwig: 1,
      type: "close",
    });
  });
});

describe("fromFrame", () => {
  const ok = { origin: ORIGIN, source: frameWindow, data: heightMessage(300) };

  it("accepts a message from its own frame on the pages origin", () => {
    expect(fromFrame(ok, ORIGIN, frame)).toEqual(heightMessage(300));
  });

  it("refuses another origin, even with the right shape", () => {
    for (const origin of [
      "https://evil.example",
      "https://other.papertwig.link",
      "http://acme.papertwig.link",
      "https://acme.papertwig.link.evil.example",
      "null",
    ]) {
      expect(fromFrame({ ...ok, origin }, ORIGIN, frame), origin).toBeNull();
    }
  });

  it("refuses a message from the host page or another frame", () => {
    expect(fromFrame({ ...ok, source: { name: "host page" } }, ORIGIN, frame)).toBeNull();
    expect(fromFrame({ ...ok, source: null }, ORIGIN, frame)).toBeNull();
    // A removed frame has no window, so nothing can claim to be it.
    expect(fromFrame({ ...ok, source: null }, ORIGIN, { contentWindow: null })).toBeNull();
  });

  it("refuses a bad shape from the right frame", () => {
    expect(fromFrame({ ...ok, data: { papertwig: 1, type: "height" } }, ORIGIN, frame)).toBeNull();
  });
});

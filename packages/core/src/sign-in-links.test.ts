import { describe, expect, it } from "vitest";
import { linkWaitText, nextLinkAt, readSentLinks } from "./sign-in-links.ts";

const T = 1_800_000_000_000;
const MIN = 60_000;
const at = (...times: number[]) => times.map((t) => ({ email: "maya@acme.co", at: t }));

describe("nextLinkAt", () => {
  it("lets an address with no links have one", () => {
    expect(nextLinkAt([], "maya@acme.co")).toBe(0);
    expect(nextLinkAt(at(T), "sam@acme.co")).toBe(0);
  });

  it("waits 30 seconds after the first two links", () => {
    expect(nextLinkAt(at(T), "maya@acme.co")).toBe(T + 30_000);
    expect(nextLinkAt(at(T, T + MIN), "maya@acme.co")).toBe(T + MIN + 30_000);
  });

  it("after the third, waits until 15 minutes from the first", () => {
    expect(nextLinkAt(at(T, T + MIN, T + 2 * MIN), "maya@acme.co")).toBe(T + 15 * MIN);
  });

  it("matches the address as the server does, whatever its case", () => {
    expect(nextLinkAt(at(T, T + MIN, T + 2 * MIN), " MAYA@Acme.co ")).toBe(T + 15 * MIN);
  });

  it("starts a new window once the first has passed", () => {
    const sent = at(T, T + MIN, T + 2 * MIN, T + 15 * MIN);
    expect(nextLinkAt(sent, "maya@acme.co")).toBe(T + 15 * MIN + 30_000);
  });
});

describe("readSentLinks", () => {
  it("drops links over an hour old, and ones from the future", () => {
    const raw = JSON.stringify(at(T - 61 * MIN, T - 59 * MIN, T + MIN));
    expect(readSentLinks(raw, T)).toEqual(at(T - 59 * MIN));
  });

  it.each([null, "", "{", "{}", '["x",null,{"email":1,"at":2}]'])("reads %j as none", (raw) => {
    expect(readSentLinks(raw, T)).toEqual([]);
  });
});

describe("linkWaitText", () => {
  it.each([
    [1, "Resend in 0:01"],
    [59, "Resend in 0:59"],
    [60, "Try again in 1 min"],
    [61, "Try again in 2 min"],
    [840, "Try again in 14 min"],
  ])("%d seconds is %j", (seconds, text) => {
    expect(linkWaitText(seconds)).toBe(text);
  });
});

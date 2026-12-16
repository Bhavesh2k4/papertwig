import { describe, expect, it } from "vitest";
import {
  claimExpired,
  domainAllowance,
  domainFits,
  hasOwnershipValue,
  maxExtraDomains,
  ownershipRecord,
  parseHostname,
} from "./custom-domain.ts";
import { PLANS } from "./plans.ts";

describe("parseHostname", () => {
  it.each([
    ["forms.example.com", "forms.example.com"],
    ["  Forms.Example.COM ", "forms.example.com"],
    ["https://forms.example.com/", "forms.example.com"],
    ["forms.example.com.", "forms.example.com"],
    ["a.b.example.co.uk", "a.b.example.co.uk"],
    ["xn--bcher-kva.example.com", "xn--bcher-kva.example.com"],
  ])("accepts %j", (input, hostname) => {
    expect(parseHostname(input)).toEqual({ ok: true, hostname });
  });

  it.each([
    "",
    "example.com",
    "forms.example.com/path",
    "forms.example.com:8443",
    "-forms.example.com",
    "forms..example.com",
    "1.2.3.4",
    "forms example.com",
    "*.example.com",
    `${"a".repeat(64)}.example.com`,
  ])("refuses %j", (input) => {
    expect(parseHostname(input).ok).toBe(false);
  });

  it.each([
    "acme.papertwig.link",
    "forms.papertwigstg.page",
    "papertwig.link",
    "x.papertwig.com",
    "a.b.localhost",
    "a.b.workers.dev",
  ])("refuses our own %j", (input) => {
    expect(parseHostname(input)).toEqual({ ok: false, error: "That address is Papertwig’s own." });
  });

  it("says why a bare domain cannot be used", () => {
    const r = parseHostname("example.com");
    expect(r.ok === false && r.error).toMatch(/subdomain/);
  });
});

describe("ownership record", () => {
  it("names the TXT record and its value", () => {
    expect(ownershipRecord("forms.example.com", "abc")).toEqual({
      name: "_papertwig.forms.example.com",
      value: "papertwig-verify=abc",
    });
  });

  it("finds the value among other answers, and only the exact one", () => {
    expect(hasOwnershipValue(["v=spf1", " papertwig-verify=abc "], "abc")).toBe(true);
    expect(hasOwnershipValue(["papertwig-verify=abcd"], "abc")).toBe(false);
    expect(hasOwnershipValue([], "abc")).toBe(false);
  });
});

describe("domain allowance", () => {
  it("adds extras only where the plan sells them", () => {
    expect(domainAllowance(5, 2, true)).toBe(7);
    expect(domainAllowance(1, 2, false)).toBe(1);
  });

  it("caps extras at one domain per project: Pro 20 projects, 5 included, 15 extras", () => {
    expect(maxExtraDomains(PLANS.pro.limits)).toBe(15);
    expect(maxExtraDomains({ projects: 3, customDomains: 5 })).toBe(0);
    expect(domainAllowance(5, -1, true)).toBe(5);
  });

  it("keeps the oldest connected domains and none of a locked project", () => {
    expect(domainFits({ projectLocked: false, olderConnected: 0, allowance: 1 })).toBe(true);
    expect(domainFits({ projectLocked: false, olderConnected: 1, allowance: 1 })).toBe(false);
    expect(domainFits({ projectLocked: true, olderConnected: 0, allowance: 5 })).toBe(false);
    expect(domainFits({ projectLocked: false, olderConnected: 0, allowance: 0 })).toBe(false);
  });
});

describe("claimExpired", () => {
  it("expires after three days", () => {
    const made = new Date("2026-12-01T00:00:00Z");
    expect(claimExpired(made, new Date("2026-12-04T00:00:00Z"))).toBe(false);
    expect(claimExpired(made, new Date("2026-12-04T00:00:01Z"))).toBe(true);
  });
});

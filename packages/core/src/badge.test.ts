import { describe, expect, it } from "vitest";
import {
  badgeHref,
  parseAppOrigin,
  readSignupSource,
  signInCallbacks,
  withSignupSource,
} from "./badge.ts";

describe("readSignupSource", () => {
  it("reads the badge", () => {
    expect(readSignupSource("badge")).toBe("badge");
  });

  it.each([
    undefined,
    null,
    "",
    "Badge",
    "BADGE",
    " badge",
    "badge ",
    "badges",
    "google",
    "b".repeat(10_000),
    ["badge"],
    1,
  ])("ignores %j", (value) => {
    expect(readSignupSource(value)).toBeNull();
  });
});

describe("signInCallbacks", () => {
  it("sends everyone to the dashboard without a source", () => {
    expect(signInCallbacks(null)).toEqual({ callbackURL: "/dashboard" });
  });

  it("sends a new account from the badge to the welcome route", () => {
    expect(signInCallbacks("badge")).toEqual({
      callbackURL: "/dashboard",
      newUserCallbackURL: "/sign-in/welcome?from=badge",
    });
  });
});

describe("withSignupSource", () => {
  it("leaves a path alone without a source", () => {
    expect(withSignupSource("/sign-in?error=rate", null)).toBe("/sign-in?error=rate");
  });

  it("adds the source to a path with or without a query", () => {
    expect(withSignupSource("/sign-in/check-email", "badge")).toBe(
      "/sign-in/check-email?from=badge",
    );
    expect(withSignupSource("/sign-in?error=rate", "badge")).toBe("/sign-in?error=rate&from=badge");
  });
});

describe("parseAppOrigin", () => {
  it.each([
    ["https://papertwig.com", "https://papertwig.com"],
    ["https://papertwig.com/", "https://papertwig.com"],
    [
      "https://papertwig-app-preview.example.workers.dev",
      "https://papertwig-app-preview.example.workers.dev",
    ],
    ["http://localhost:5173", "http://localhost:5173"],
    ["http://127.0.0.1:4301/", "http://127.0.0.1:4301"],
    ["http://app.localhost:4301", "http://app.localhost:4301"],
  ])("accepts %s", (value, origin) => {
    expect(parseAppOrigin(value)).toBe(origin);
  });

  it.each([
    "",
    "papertwig.com",
    "http://papertwig.com",
    "http://localhost.evil.com",
    "javascript:alert(1)",
    "ftp://papertwig.com",
    "https://papertwig.com/app",
    "https://papertwig.com/?x=1",
    "https://papertwig.com/#top",
    "https://user:pass@papertwig.com",
  ])("refuses %j", (value) => {
    expect(parseAppOrigin(value)).toBeNull();
  });
});

describe("badgeHref", () => {
  it("tags the landing page link", () => {
    expect(badgeHref("https://papertwig.com")).toBe(
      "https://papertwig.com/?utm_source=badge&utm_medium=form",
    );
  });
});

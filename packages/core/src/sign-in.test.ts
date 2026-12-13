import { describe, expect, it } from "vitest";
import {
  maySignUp,
  parseSignupEmails,
  SIGN_IN_ERRORS,
  SignInInput,
  signInErrorMessage,
} from "./sign-in.ts";

describe("SignInInput", () => {
  it("trims and lower-cases the email", () => {
    expect(SignInInput.parse({ email: "  Person@Example.TEST " })).toEqual({
      email: "person@example.test",
    });
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["not an email", "person"],
    ["two addresses", "a@example.test,b@example.test"],
    ["header injection", "a@example.test\r\nbcc:b@example.test"],
    ["not a string", 42],
  ])("rejects %s", (_name, email) => {
    expect(SignInInput.safeParse({ email }).success).toBe(false);
  });

  it("accepts 254 characters and rejects 255", () => {
    const at254 = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
    expect(at254).toHaveLength(254);
    expect(SignInInput.safeParse({ email: at254 }).success).toBe(true);
    expect(SignInInput.safeParse({ email: `a${at254}` }).success).toBe(false);
  });
});

describe("signInErrorMessage", () => {
  it("shows nothing without a code", () => {
    expect(signInErrorMessage(undefined)).toBeUndefined();
    expect(signInErrorMessage("")).toBeUndefined();
  });

  it("maps our codes", () => {
    expect(signInErrorMessage("rate")).toBe(SIGN_IN_ERRORS.rate);
    expect(signInErrorMessage("google")).toBe(SIGN_IN_ERRORS.google);
  });

  it("shows the link message for Better Auth codes and anything unknown", () => {
    expect(signInErrorMessage("INVALID_TOKEN")).toBe(SIGN_IN_ERRORS.link);
    expect(signInErrorMessage("EXPIRED_TOKEN")).toBe(SIGN_IN_ERRORS.link);
    expect(signInErrorMessage("<script>")).toBe(SIGN_IN_ERRORS.link);
    expect(signInErrorMessage("toString")).toBe(SIGN_IN_ERRORS.link);
  });

  it("shows the Google message for Google's codes", () => {
    expect(signInErrorMessage("access_denied", "google")).toBe(SIGN_IN_ERRORS.google);
    expect(signInErrorMessage("account not linked", "google")).toBe(SIGN_IN_ERRORS.google);
    expect(signInErrorMessage("rate", "google")).toBe(SIGN_IN_ERRORS.rate);
  });
});

describe("sign-up allowlist", () => {
  it("lets anyone sign up when unset or blank", () => {
    expect(parseSignupEmails(undefined)).toBeNull();
    expect(parseSignupEmails("  ")).toBeNull();
    expect(maySignUp(null, "anyone@example.test")).toBe(true);
  });

  it("reads a comma-separated list, trimmed and lower-cased", () => {
    const allowed = parseSignupEmails(" Ada@Example.test, bo@example.test ,,");
    expect(allowed).toEqual(new Set(["ada@example.test", "bo@example.test"]));
    expect(maySignUp(allowed, "ADA@example.test ")).toBe(true);
    expect(maySignUp(allowed, "cy@example.test")).toBe(false);
  });

  it("lets nobody sign up when the list has no address", () => {
    expect(maySignUp(parseSignupEmails(","), "ada@example.test")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { isDisposableEmail } from "./disposable-email.ts";
import {
  canonicalEmail,
  newRefCode,
  REF_CODE_PATTERN,
  readRefCode,
  referralOutcome,
} from "./waitlist-referral.ts";

describe("ref codes", () => {
  it("are ten characters of the code alphabet, and differ", () => {
    const codes = new Set(Array.from({ length: 500 }, newRefCode));
    expect(codes.size).toBe(500);
    for (const c of codes) expect(c).toMatch(REF_CODE_PATTERN);
    expect([...codes].join("")).not.toMatch(/[ilou]/);
  });

  it("are read trimmed and in lower case; anything else is no code", () => {
    expect(readRefCode(" 0123ABCDEF ")).toBe("0123abcdef");
    expect(readRefCode(undefined)).toBeNull();
    expect(readRefCode("")).toBeNull();
    expect(readRefCode("0123abcde")).toBeNull(); // nine
    expect(readRefCode("0123abcdefg")).toBeNull(); // eleven
    expect(readRefCode("0123abcdei")).toBeNull(); // i is not in the alphabet
    expect(readRefCode("0123 abcde")).toBeNull();
    expect(readRefCode("0123abcde'")).toBeNull();
  });
});

describe("canonicalEmail", () => {
  it("drops a plus tag at any domain", () => {
    expect(canonicalEmail("ada+launch@example.com")).toBe("ada@example.com");
    expect(canonicalEmail("ada+a+b@example.com")).toBe("ada@example.com");
    expect(canonicalEmail("ada@example.com")).toBe("ada@example.com");
  });

  it("drops dots for Gmail and treats googlemail as gmail", () => {
    expect(canonicalEmail("a.d.a+x@gmail.com")).toBe("ada@gmail.com");
    expect(canonicalEmail("a.da@googlemail.com")).toBe("ada@gmail.com");
  });

  it("keeps dots elsewhere, where they can be different people", () => {
    expect(canonicalEmail("a.da@example.com")).toBe("a.da@example.com");
    expect(canonicalEmail("a.da@outlook.com")).toBe("a.da@outlook.com");
  });

  it("leaves a local part that would be empty", () => {
    expect(canonicalEmail("+tag@example.com")).toBe("+tag@example.com");
    expect(canonicalEmail("...@gmail.com")).toBe("...@gmail.com");
  });

  it("uses the last @", () => {
    expect(canonicalEmail('"a@b"+x@example.com')).toBe('"a@b"@example.com');
  });
});

describe("isDisposableEmail", () => {
  it("knows throwaway and alias domains, and domains under them", () => {
    expect(isDisposableEmail("x@mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@MAILINATOR.com")).toBe(true);
    expect(isDisposableEmail("x@inbox.mailinator.com")).toBe(true);
    expect(isDisposableEmail("x@yopmail.com")).toBe(true);
    expect(isDisposableEmail("x@duck.com")).toBe(true);
  });

  it("lets the big providers and company domains through", () => {
    for (const d of ["gmail.com", "outlook.com", "yahoo.com", "icloud.com", "proton.me"]) {
      expect(isDisposableEmail(`x@${d}`)).toBe(false);
    }
    expect(isDisposableEmail("x@example.com")).toBe(false);
    expect(isDisposableEmail("x@mailinator.com.example.org")).toBe(false);
  });
});

describe("referralOutcome", () => {
  const isDisposable = (e: string) => e.endsWith("@throwaway.test");
  const outcome = (invitee: string, referrer: string) =>
    referralOutcome({
      inviteeEmail: invitee,
      inviteeCanonical: canonicalEmail(invitee),
      referrerCanonical: canonicalEmail(referrer),
      isDisposable,
    });

  it("counts a different person at a real domain", () => {
    expect(outcome("bob@example.com", "ada@example.com")).toBe("counts");
  });

  it("refuses the referrer's own inbox, plus-address and Gmail dots included", () => {
    expect(outcome("ada+2@example.com", "ada@example.com")).toBe("self");
    expect(outcome("ada+2@example.com", "ada+1@example.com")).toBe("self");
    expect(outcome("a.da@gmail.com", "ada+x@googlemail.com")).toBe("self");
  });

  it("refuses a disposable invitee", () => {
    expect(outcome("bob@throwaway.test", "ada@example.com")).toBe("disposable");
  });
});

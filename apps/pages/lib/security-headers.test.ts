import { describe, expect, it } from "vitest";
import { securityHeaders } from "./security-headers.ts";

const LOCKED = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
};

describe("securityHeaders", () => {
  it("forbids framing everywhere but embedded forms", () => {
    for (const path of [
      "/",
      "/waitlist",
      "/embed",
      "/embedded/x",
      "/verify",
      "/verify/confirm",
      "/submit",
      "/w.js",
      "/x/embed/waitlist",
    ]) {
      expect(securityHeaders(path), path).toEqual(LOCKED);
    }
  });

  it("lets any site frame /embed/<form>", () => {
    expect(securityHeaders("/embed/waitlist")).toEqual({
      "content-security-policy": "frame-ancestors *; base-uri 'self'; object-src 'none'",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
    });
  });

  it("leaves a stored file's own policy and referrer rule alone", () => {
    expect(securityHeaders("/files/0193")).toEqual({
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
    });
  });
});

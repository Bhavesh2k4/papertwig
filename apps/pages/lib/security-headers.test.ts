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
      "/api/events",
      "/api/self/x",
    ]) {
      expect(securityHeaders(path), path).toEqual(LOCKED);
    }
  });

  it("lets the form's allowed sites frame /embed/<form>", () => {
    expect(securityHeaders("/embed/waitlist", "*")).toEqual({
      "content-security-policy": "frame-ancestors *; base-uri 'self'; object-src 'none'",
      "referrer-policy": "strict-origin-when-cross-origin",
      "x-content-type-options": "nosniff",
    });
    expect(
      securityHeaders("/embed/waitlist", "https://example.com")["content-security-policy"],
    ).toBe("frame-ancestors https://example.com; base-uri 'self'; object-src 'none'");
  });

  it("lets no site frame an embed path without a policy, nor any other path with one", () => {
    expect(securityHeaders("/embed/waitlist")["content-security-policy"]).toBe(
      LOCKED["content-security-policy"],
    );
    expect(securityHeaders("/waitlist", "*")).toEqual(LOCKED);
  });

  it("leaves a stored file's own policy and referrer rule alone", () => {
    expect(securityHeaders("/files/0193")).toEqual({
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
    });
  });

  it("sends no referrer from the owner's signed link, and is otherwise locked", () => {
    expect(securityHeaders("/api/self")).toEqual({ ...LOCKED, "referrer-policy": "no-referrer" });
  });
});

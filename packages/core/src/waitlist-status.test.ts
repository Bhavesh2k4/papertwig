import { describe, expect, it } from "vitest";
import { VOTE_VERIFY_PATH, voteLink } from "./vote.ts";
import { newVerifyToken } from "./waitlist.ts";
import {
  linkToken,
  progressLines,
  referralUrl,
  shareText,
  statusLink,
  statusShareLinks,
} from "./waitlist-status.ts";

describe("links", () => {
  it("carries the token under the name Cloudflare's logs blank", () => {
    const url = new URL(statusLink("https://acme.papertwig.link", "abc_DEF-123"));
    expect(url.origin).toBe("https://acme.papertwig.link");
    expect(url.pathname).toBe("/verify");
    expect([...url.searchParams]).toEqual([["token", "abc_DEF-123"]]);
  });

  it("gives the token back from a signup's or a voter's link, and nothing else", () => {
    const token = newVerifyToken();
    const vote = voteLink("https://acme.papertwig.link", token);
    expect(new URL(vote).pathname).toBe(VOTE_VERIFY_PATH);
    expect(linkToken(vote)).toBe(token);
    expect(linkToken(statusLink("https://acme.papertwig.link", token))).toBe(token);
    expect(linkToken("https://acme.papertwig.link/verify")).toBeNull();
    expect(linkToken("https://acme.papertwig.link/verify?token=short")).toBeNull();
  });

  it("adds the person's code to the waitlist's address", () => {
    expect(referralUrl("https://acme.papertwig.link/launch", "0123abcdef")).toBe(
      "https://acme.papertwig.link/launch?ref=0123abcdef",
    );
  });
});

describe("shareText", () => {
  it("names the waitlist on one line", () => {
    expect(shareText("  Acme\n  launch ")).toBe("Join me on the Acme launch waitlist");
  });

  it("cuts a long name to 80 characters", () => {
    const text = shareText("a".repeat(200));
    expect(text).toBe(`Join me on the ${"a".repeat(79)}… waitlist`);
  });
});

describe("statusShareLinks", () => {
  it("encodes the address and words for every network", () => {
    const url = "https://acme.papertwig.link/launch?ref=0123abcdef";
    const links = statusShareLinks(url, "Join me & you");
    expect(links.map((l) => l.network)).toEqual(["X", "LinkedIn", "Facebook", "WhatsApp", "Email"]);
    for (const l of links) {
      expect(l.href).not.toContain("?ref=0123abcdef");
      expect(l.href).not.toContain(" ");
    }
    const wa = new URL(links[3]?.href ?? "");
    expect(wa.searchParams.get("text")).toBe(`Join me & you: ${url}`);
    const mail = new URL(links[4]?.href ?? "");
    expect(mail.protocol).toBe("mailto:");
    expect(mail.searchParams.get("subject")).toBe("Join me & you");
    expect(mail.searchParams.get("body")).toBe(`Join me & you: ${url}`);
  });
});

describe("progressLines", () => {
  it("invites the first referral", () => {
    expect(progressLines({ boost: 5, counted: 0, pending: 0 })).toEqual([
      "No friends have joined through your link yet.",
      "Each friend who joins and confirms moves you up 5 places.",
    ]);
  });

  it("counts places moved and friends still to confirm", () => {
    expect(progressLines({ boost: 5, counted: 2, pending: 1 })).toEqual([
      "2 friends joined through your link: you moved up 10 places.",
      "1 friend joined but hasn't confirmed yet.",
      "Each friend who joins and confirms moves you up 5 places.",
    ]);
    expect(progressLines({ boost: 1, counted: 1, pending: 3 })).toEqual([
      "1 friend joined through your link: you moved up 1 place.",
      "3 friends joined but haven't confirmed yet.",
      "Each friend who joins and confirms moves you up 1 place.",
    ]);
  });

  it("promises no places when the boost is off", () => {
    const lines = progressLines({ boost: 0, counted: 3, pending: 0 });
    expect(lines).toEqual(["3 friends joined through your link."]);
    expect(progressLines({ boost: 0, counted: 0, pending: 0 })).toEqual([
      "No friends have joined through your link yet.",
    ]);
  });
});

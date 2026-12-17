import { describe, expect, it } from "vitest";
import { InviteInput, inviteExpiry, inviteLink, mayResend, seatsMessage } from "./invite.ts";

describe("invites", () => {
  const now = new Date("2026-12-17T10:00:00Z");

  it("lower-cases the address like sign-in does", () => {
    expect(InviteInput.parse({ email: "  Sam@Example.TEST " }).email).toBe("sam@example.test");
    expect(InviteInput.safeParse({ email: "nope" }).success).toBe(false);
  });

  it("expires 7 days after it was sent, and resends after an hour", () => {
    expect(inviteExpiry(now).toISOString()).toBe("2026-12-24T10:00:00.000Z");
    expect(mayResend(now, new Date(now.getTime() + 59 * 60_000))).toBe(false);
    expect(mayResend(now, new Date(now.getTime() + 60 * 60_000))).toBe(true);
  });

  it("links to the app's invite page", () => {
    expect(inviteLink("https://app.example", "abc")).toBe("https://app.example/invite/abc");
  });

  it("says why there's no seat", () => {
    expect(seatsMessage(0, 0)).toBe("Inviting people needs Starter or Pro.");
    expect(seatsMessage(3, 3)).toBe(
      "Your plan includes 3 people across your workspaces, and 3 seats are taken. Remove someone or cancel an invite, or change your plan.",
    );
    expect(seatsMessage(1, 1)).toContain("1 person across your workspaces, and 1 seat is taken");
  });
});

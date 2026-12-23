import { describe, expect, it } from "vitest";
import {
  InviteInput,
  inviteExpiry,
  inviteLink,
  mayResend,
  seatAllowance,
  seatsMessage,
} from "./invite.ts";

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
      "You have 3 seats across your workspaces, and 3 are taken. Remove someone or cancel an invite, or add a seat on the Plan page.",
    );
    expect(seatsMessage(1, 1)).toContain("1 seat across your workspaces, and 1 is taken");
  });

  it("extra seats count only on a plan that sells them", () => {
    expect(seatAllowance("free", 0)).toBe(0);
    expect(seatAllowance("free", 4)).toBe(0);
    expect(seatAllowance("starter", 0)).toBe(3);
    expect(seatAllowance("starter", 2)).toBe(5);
    expect(seatAllowance("pro", 1)).toBe(11);
  });
});

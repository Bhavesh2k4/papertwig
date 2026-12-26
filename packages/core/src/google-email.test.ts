import { describe, expect, it } from "vitest";
import {
  GOOGLE_TICKET_MS,
  googleEmail,
  isGoogleEmail,
  openGoogleAsk,
  sealGoogleAsk,
  sealGoogleTicket,
} from "./google-email.ts";
import { importSealKey } from "./seal.ts";

const key = await importSealKey(btoa("k".repeat(32)));
const other = await importSealKey(btoa("o".repeat(32)));
const NOW = new Date("2026-12-26T10:00:00Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const origin = "https://acme.papertwig.link";
const nonce = "a".repeat(32);

describe("isGoogleEmail", () => {
  it("takes Gmail and Workspace addresses Google verified, and nothing else", () => {
    const is = (email: string, email_verified = true, hd?: string) =>
      isGoogleEmail({ email, email_verified, hd });
    expect(is("ada@gmail.com")).toBe(true);
    expect(is("Ada@GMAIL.com")).toBe(true);
    expect(is("ada@acme.com", true, "acme.com")).toBe(true);
    // A Google account made on someone's own address: it may have changed hands since.
    expect(is("ada@acme.com")).toBe(false);
    expect(is("ada@acme.com", true, "")).toBe(false);
    expect(is("ada@notgmail.com")).toBe(false);
    expect(is("ada@gmail.com", false)).toBe(false);
    expect(is("ada@acme.com", false, "acme.com")).toBe(false);
  });
});

describe("a ticket", () => {
  const ticketFor = (email = "Ada@Gmail.com") =>
    sealGoogleTicket(key, { origin, nonce, email }, NOW);

  it("proves its email, in lower case, on that host for that press", async () => {
    const ticket = await ticketFor();
    expect(await googleEmail(key, { ticket, nonce }, origin, NOW)).toBe("ada@gmail.com");
    expect(ticket).not.toContain("ada");
  });

  it("proves nothing elsewhere, late, changed or under another key", async () => {
    const ticket = await ticketFor();
    const read = (
      over: { ticket?: string; nonce?: string } = {},
      at = origin,
      now = NOW,
      k = key,
    ) => googleEmail(k, { ticket, nonce, ...over }, at, now);
    expect(await read({ nonce: "b".repeat(32) })).toBeNull();
    expect(await read({}, "https://evil.papertwig.link")).toBeNull();
    expect(await read({}, origin, later(GOOGLE_TICKET_MS))).toBeNull();
    expect(await read({}, origin, NOW, other)).toBeNull();
    expect(await read({ ticket: `${ticket.slice(0, 60)}AAAA${ticket.slice(64)}` })).toBeNull();
    for (const bad of ["", "x", "%%%", "e30"]) expect(await read({ ticket: bad })).toBeNull();
  });

  it("is not an ask, nor an ask a ticket", async () => {
    const ask = await sealGoogleAsk(key, { origin, nonce }, NOW);
    expect(await openGoogleAsk(key, ask, NOW)).toMatchObject({ origin, nonce });
    expect(await googleEmail(key, { ticket: ask, nonce }, origin, NOW)).toBeNull();
    expect(await openGoogleAsk(key, await ticketFor(), NOW)).toBeNull();
  });
});

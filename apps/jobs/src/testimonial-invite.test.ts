import { importHmacKey } from "@papertwig/core/file-link";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import { INVITES_CHECK, readInviteLink } from "@papertwig/core/testimonial-invite";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { InviteToSend } from "@papertwig/db/testimonial-invite-send";
import type { SendResult } from "@papertwig/email";
import { log } from "@papertwig/platform/log";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  INVITES_RUN,
  sendInvites,
  type TestimonialInviteDeps,
  testimonialInviteHandlers,
} from "./testimonial-invite.ts";

// Phase 10: invites to leave a testimonial, with the database and Resend as stand-ins.

const key = await importHmacKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(3))), "KEY");
const ID = "0197b6a0-0000-7000-8000-000000000001";
const site = (() => {
  const parsed = parsePagesUrl("https://{project}.papertwig.link");
  if (!parsed) throw new Error("bad site");
  return parsed;
})();
const tx = {} as Tx;
const job = (data: unknown = { inviteId: ID }) =>
  ({ id: "job-1", workspaceId: "ws-1", topic: "testimonial.invite", data }) as OutboxJob;
const invite = (over: Partial<InviteToSend> = {}): InviteToSend => ({
  email: "ada@example.com",
  message: "Would you?",
  reminder: false,
  project: { name: "Acme", slug: "acme" },
  ...over,
});

function deps(found: InviteToSend | null, answer: SendResult = { ok: true }) {
  return {
    from: "Papertwig <hello@mail.papertwig.com>",
    send: vi.fn<TestimonialInviteDeps["send"]>(async () => answer),
    takeInvite: vi.fn(async () => found),
    inviteSent: vi.fn<TestimonialInviteDeps["inviteSent"]>(async () => {}),
    replyAddress: vi.fn(async () => "owner@example.com"),
    voterKey: async () => key,
    pagesSite: () => site,
  };
}
const run = (d: ReturnType<typeof deps>, j = job()) =>
  testimonialInviteHandlers(d)["testimonial.invite"](j, tx);

afterEach(() => vi.restoreAllMocks());

describe("testimonial.invite handler", () => {
  it("sends the owner's message with links only this customer has", async () => {
    const d = deps(invite());
    await run(d);
    const [message, idempotency] = d.send.mock.calls[0] ?? [];
    expect(idempotency).toBe("testimonial-invite/job-1");
    expect(message).toMatchObject({
      from: "Acme via Papertwig <hello@mail.papertwig.com>",
      to: "ada@example.com",
      replyTo: "owner@example.com",
      subject: "Would you leave Acme a testimonial?",
    });
    const link = new URL(/Write a testimonial: (\S+)/.exec(message?.text ?? "")?.[1] ?? "");
    expect(link.origin + link.pathname).toBe("https://acme.papertwig.link/testimonial");
    const [i, t] = [link.searchParams.get("i"), link.searchParams.get("t")];
    expect(await readInviteLink(key, "reply", i, t)).toBe(ID);
    // The same link can't unsubscribe, and the one that can opens nothing.
    expect(await readInviteLink(key, "stop", i, t)).toBeNull();
    expect(message?.headers?.["List-Unsubscribe"]).toMatch(
      /^<https:\/\/acme\.papertwig\.link\/testimonial\/unsubscribe\/confirm\?i=/,
    );
    expect(d.inviteSent).toHaveBeenCalledExactlyOnceWith(tx, "ws-1", ID, "sent");
  });

  it("sends the reminder as one", async () => {
    const d = deps(invite({ reminder: true }));
    await run(d);
    expect(d.send.mock.calls[0]?.[0].subject).toMatch(/^Reminder: /);
    expect(d.inviteSent).toHaveBeenCalledExactlyOnceWith(tx, "ws-1", ID, "reminded");
  });

  it("sends nothing for one that was removed, answered or stopped", async () => {
    const d = deps(null);
    await run(d);
    expect(d.send).not.toHaveBeenCalled();
    expect(d.inviteSent).not.toHaveBeenCalled();
  });

  it("marks a refused address, and tries again when Resend is down", async () => {
    vi.spyOn(log, "error").mockImplementation(() => {});
    vi.spyOn(log, "warn").mockImplementation(() => {});
    const refused = deps(invite(), { ok: false, permanent: true, code: "bad", status: 422 });
    await run(refused);
    expect(refused.inviteSent).toHaveBeenCalledExactlyOnceWith(tx, "ws-1", ID, "failed");
    const down = deps(invite(), { ok: false, permanent: false, code: "down", status: 503 });
    await expect(run(down)).rejects.toThrow("email send failed");
    expect(down.inviteSent).not.toHaveBeenCalled();
  });

  it("refuses a payload that names no invite", async () => {
    await expect(run(deps(invite()), job({}))).rejects.toThrow("invalid_payload");
  });
});

describe("sendInvites", () => {
  it("queues what is due, and looks again only after a full run", async () => {
    vi.spyOn(log, "info").mockImplementation(() => {});
    const later = vi.fn();
    await sendInvites({ queue: async () => ["a", "b"], later });
    expect(later.mock.calls).toEqual([
      [{ id: "a" }, 0],
      [{ id: "b" }, 0],
    ]);
    const full = vi.fn();
    const ids = Array.from({ length: INVITES_RUN }, (_, i) => `${i}`);
    await sendInvites({ queue: async () => ids, later: full });
    expect(full).toHaveBeenLastCalledWith(INVITES_CHECK, 0);
  });
});

import { describe, expect, it } from "vitest";
import { importHmacKey } from "./file-link.ts";
import {
  INVITES_ERRORS,
  INVITES_WAITING_MAX,
  InviteCustomersInput,
  inviteLinks,
  inviteMessage,
  invitesAddedMessage,
  parseInviteEmails,
  readInviteLink,
} from "./testimonial-invite.ts";

const PROJECT = "0197b6a0-0000-7000-8000-000000000001";
const ID = "0197b6a0-0000-7000-8000-000000000002";
const good = {
  projectId: PROJECT,
  emails: "ada@example.com",
  message: "Would you?",
  permission: "yes",
};
const problem = (over: object) =>
  InviteCustomersInput.safeParse({ ...good, ...over }).error?.issues[0]?.message;

describe("parseInviteEmails", () => {
  it("reads a list, a column and an email's To line, once each and lower case", () => {
    const text = `Ada@Example.com, grace@example.com; Ada <ada@example.com>
      "Lin, Mei" <mei@example.com>\tmailto:o'neil@example.com
      Name,Email\nSam,sam@example.com.`;
    expect(parseInviteEmails(text)).toEqual({
      emails: [
        "ada@example.com",
        "grace@example.com",
        "mei@example.com",
        "o'neil@example.com",
        "sam@example.com",
      ],
      bad: [],
    });
  });

  it("names what was meant as an address and isn't one", () => {
    expect(parseInviteEmails("ada@example, @grace, just words")).toEqual({
      emails: [],
      bad: ["ada@example", "@grace"],
    });
  });
});

describe("InviteCustomersInput", () => {
  it("takes addresses, a message and the tick", () => {
    expect(InviteCustomersInput.parse({ ...good, message: " Hi\r\nAda " })).toEqual({
      ...good,
      emails: ["ada@example.com"],
      message: "Hi\nAda",
    });
    expect(
      InviteCustomersInput.safeParse({ ...good, message: inviteMessage("Acme") }).success,
    ).toBe(true);
  });

  it("refuses the rest, saying why", () => {
    expect(problem({ emails: "nobody" })).toBe(INVITES_ERRORS.none);
    expect(problem({ emails: "a@b, c@d, e@f, g@h ada@example.com" })).toBe(
      "Not an email address: a@b, c@d, e@f and 1 more.",
    );
    const many = Array.from({ length: INVITES_WAITING_MAX + 1 }, (_, i) => `a${i}@example.com`);
    expect(problem({ emails: many.join("\n") })).toBe(INVITES_ERRORS.tooMany);
    expect(problem({ message: "  " })).toBe(INVITES_ERRORS.message);
    expect(problem({ message: "x".repeat(1001) })).toBe(INVITES_ERRORS.message);
    expect(problem({ message: "See HTTPS://evil.example" })).toBe(INVITES_ERRORS.links);
    expect(problem({ message: "See www.evil.example" })).toBe(INVITES_ERRORS.links);
    expect(problem({ permission: undefined })).toBe(INVITES_ERRORS.permission);
  });
});

describe("invite links", () => {
  it("open only what each is for, and only when we signed them", async () => {
    const make = (n: number) =>
      importHmacKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(n))), "KEY");
    const key = await make(1);
    const links = await inviteLinks(key, "https://acme.papertwig.link", ID);
    const parts = (href: string) => {
      const { pathname, searchParams } = new URL(href);
      return { pathname, i: searchParams.get("i"), t: searchParams.get("t") };
    };
    const reply = parts(links.reply);
    const stop = parts(links.stop);
    expect([reply.pathname, stop.pathname, parts(links.oneClick).pathname]).toEqual([
      "/testimonial",
      "/testimonial/unsubscribe",
      "/testimonial/unsubscribe/confirm",
    ]);
    expect(await readInviteLink(key, "reply", reply.i, reply.t)).toBe(ID);
    expect(await readInviteLink(key, "stop", stop.i, stop.t)).toBe(ID);
    expect(await readInviteLink(key, "stop", reply.i, reply.t)).toBeNull();
    expect(await readInviteLink(await make(2), "reply", reply.i, reply.t)).toBeNull();
    expect(await readInviteLink(key, "reply", PROJECT, reply.t)).toBeNull();
    expect(await readInviteLink(key, "reply", reply.i, ["x"])).toBeNull();
  });
});

describe("invitesAddedMessage", () => {
  it("says what was added and what wasn't", () => {
    expect(invitesAddedMessage({ added: 1, known: 0, unsubscribed: 0 })).toBe("1 invite added.");
    expect(invitesAddedMessage({ added: 9, known: 2, unsubscribed: 1 })).toBe(
      "9 invites added. 2 were invited before. 1 unsubscribed, so they get nothing.",
    );
    expect(invitesAddedMessage({ added: 0, known: 1, unsubscribed: 0 })).toBe(
      "No invites added. 1 was invited before.",
    );
  });
});

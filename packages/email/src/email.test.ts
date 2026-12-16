import { afterEach, describe, expect, it, vi } from "vitest";
import {
  escapeHtml,
  MAGIC_LINK_PREVIEW,
  MAGIC_LINK_SUBJECT,
  magicLinkEmail,
  SUPPORT_EMAIL,
} from "./magic-link.ts";
import { opsAlertEmail } from "./ops-alert.ts";
import { DIGEST_FORMS_MAX, oneLine, responseDigestEmail } from "./response-digest.ts";
import { IDEMPOTENCY_KEY_USED, isPermanentStatus, sendEmail } from "./send.ts";

describe("magicLinkEmail", () => {
  const input = {
    url: "https://app.example/api/auth/magic-link/verify?token=abc&callbackURL=%2Fdashboard",
    to: "person@example.test",
    minutes: 10,
  };

  it("puts the link in the button, the copy box and the text part", () => {
    const email = magicLinkEmail(input);
    expect(email.text).toContain(input.url);
    const href = `href="${escapeHtml(input.url)}"`;
    expect(email.html.split(href)).toHaveLength(3);
    expect(email.html).toContain("&amp;callbackURL");
  });

  it("has the subject, inbox preview and expiry", () => {
    const email = magicLinkEmail({ ...input, minutes: 15 });
    expect(email.subject).toBe(MAGIC_LINK_SUBJECT);
    expect(email.html).toContain(MAGIC_LINK_PREVIEW);
    expect(email.html).toContain("Expires in 15 minutes");
    expect(email.text).toContain("Expires in 15 minutes.");
  });

  it("names the recipient and the support address in the footer", () => {
    const email = magicLinkEmail(input);
    for (const part of [email.html, email.text]) {
      expect(part).toContain(`This email was sent to ${input.to}`);
      expect(part).toContain(SUPPORT_EMAIL);
    }
    expect(email.html).toContain(`href="mailto:${SUPPORT_EMAIL}"`);
  });

  it("carries its images inside, each one used by the HTML", () => {
    const email = magicLinkEmail(input);
    const ids = (email.attachments ?? []).map((a) => a.contentId);
    expect(ids).toEqual(["logo", "logoMuted", "clock"]);
    for (const a of email.attachments ?? []) {
      expect(email.html).toContain(`src="cid:${a.contentId}"`);
      expect(a.contentType).toBe("image/png");
      expect(Buffer.from(a.content, "base64").subarray(1, 4).toString()).toBe("PNG");
    }
    expect(email.html).not.toMatch(/src="https?:/);
    expect(email.html).toContain('alt="Papertwig"');
  });

  it("escapes markup in the link and the address", () => {
    const email = magicLinkEmail({
      ...input,
      url: 'https://x.example/"><script>alert(1)</script>',
      to: '"><img src=x onerror=alert(1)>@example.test',
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).not.toContain("<img src=x");
    expect(email.html).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("isPermanentStatus", () => {
  it.each([
    [400, true],
    [401, true],
    [403, true],
    [422, true],
    [429, false],
    [500, false],
    [503, false],
    [null, false],
  ])("%s -> %s", (status, permanent) => {
    expect(isPermanentStatus(status)).toBe(permanent);
  });
});

describe("sendEmail", () => {
  const message = {
    from: "a@example.test",
    to: "b@example.test",
    ...magicLinkEmail({
      url: "https://x.example/",
      to: "b@example.test",
      minutes: 10,
    }),
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(response: () => Promise<Response>) {
    const calls: Request[] = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      calls.push(new Request(input, init));
      return response();
    });
    return calls;
  }

  it("sends with the idempotency key", async () => {
    const calls = stubFetch(async () => Response.json({ id: "e1" }));
    expect(await sendEmail("re_test", message, "magic-link/job-1")).toEqual({ ok: true });
    expect(calls[0]?.headers.get("idempotency-key")).toBe("magic-link/job-1");
  });

  it("marks a 422 as permanent", async () => {
    stubFetch(async () =>
      Response.json({ name: "validation_error", message: "bad", statusCode: 422 }, { status: 422 }),
    );
    expect(await sendEmail("re_test", message, "k")).toMatchObject({
      ok: false,
      permanent: true,
      status: 422,
    });
  });

  it("retries a 429 and a 500", async () => {
    for (const status of [429, 500]) {
      stubFetch(async () =>
        Response.json({ name: "x", message: "y", statusCode: status }, { status }),
      );
      expect(await sendEmail("re_test", message, "k")).toMatchObject({
        ok: false,
        permanent: false,
      });
    }
  });

  it("retries a network failure", async () => {
    stubFetch(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await sendEmail("re_test", message, "k")).toMatchObject({ ok: false, permanent: false });
  });

  it("retries a key still in use, and names a key used for another message", async () => {
    stubFetch(async () =>
      Response.json(
        { name: "concurrent_idempotent_requests", message: "busy", statusCode: 409 },
        { status: 409 },
      ),
    );
    expect(await sendEmail("re_test", message, "k")).toMatchObject({ ok: false, permanent: false });
    stubFetch(async () =>
      Response.json(
        { name: IDEMPOTENCY_KEY_USED, message: "other body", statusCode: 409 },
        { status: 409 },
      ),
    );
    expect(await sendEmail("re_test", message, "k")).toMatchObject({
      ok: false,
      permanent: true,
      code: IDEMPOTENCY_KEY_USED,
    });
  });
});

describe("responseDigestEmail", () => {
  const app = "https://app.example";
  const form = (name: string, count: number, id = name) => ({
    name,
    count,
    url: `${app}/dashboard/forms/${id}/responses`,
  });

  it("lists each form with its count and link", () => {
    const email = responseDigestEmail({
      total: 14,
      forms: [form("Contact us", 9, "f1"), form("Apply", 5, "f2")],
      dashboardUrl: `${app}/dashboard`,
    });
    expect(email.subject).toBe("Your daily summary: 14 new responses");
    expect(email.text).toContain("14 new responses since your last summary:");
    expect(email.text).toContain(`Contact us: 9\n${app}/dashboard/forms/f1/responses`);
    expect(email.html).toContain(
      `<li><a href="${app}/dashboard/forms/f2/responses">Apply</a>: 5</li>`,
    );
    expect(email.text).not.toContain("more form");
    expect(
      responseDigestEmail({ total: 1, forms: [form("A", 1)], dashboardUrl: app }).subject,
    ).toBe("Your daily summary: 1 new response");
  });

  it("lists at most DIGEST_FORMS_MAX forms and links the rest to the dashboard", () => {
    const forms = Array.from({ length: DIGEST_FORMS_MAX + 2 }, (_, i) => form(`Form ${i}`, 1));
    const email = responseDigestEmail({ total: forms.length, forms, dashboardUrl: `${app}/d` });
    expect(email.html.match(/<li>/g)).toHaveLength(DIGEST_FORMS_MAX + 1);
    expect(email.text).toContain(`and 2 more forms: ${app}/d`);
    expect(email.text).not.toContain(`Form ${DIGEST_FORMS_MAX}:`);
  });

  it("escapes form names and keeps each to one short line", () => {
    const email = responseDigestEmail({
      total: 2,
      forms: [form('<img src=x onerror="alert(1)">\r\nBcc: x@evil.test', 1), form(" \n ", 1)],
      dashboardUrl: app,
    });
    expect(email.html).not.toContain("<img");
    expect(email.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; Bcc:");
    expect(email.text).toContain("Untitled form: 1");
    const long = responseDigestEmail({
      total: 1,
      forms: [form("x".repeat(200), 1)],
      dashboardUrl: app,
    });
    expect(long.text).toContain(`${"x".repeat(59)}…: 1`);
  });
});

describe("oneLine", () => {
  it("joins lines, drops control characters and counts characters, not code units", () => {
    expect(oneLine("a\nb\u0000c\u2028d", 10)).toBe("a b c d");
    expect(oneLine("😀😀😀", 2)).toBe("😀…");
    expect(oneLine("  spaced   out  ", 20)).toBe("spaced out");
  });
});

describe("opsAlertEmail", () => {
  it("tags the subject and escapes each line", () => {
    const email = opsAlertEmail({
      subject: "Billing check fixed 1 subscription",
      lines: ["a <b>", "c"],
    });
    expect(email.subject).toBe("[Papertwig] Billing check fixed 1 subscription");
    expect(email.text).toBe("a <b>\n\nc");
    expect(email.html).toBe("<p>a &lt;b&gt;</p>\n<p>c</p>");
  });
});

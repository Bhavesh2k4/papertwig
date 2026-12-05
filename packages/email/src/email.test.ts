import { afterEach, describe, expect, it, vi } from "vitest";
import { escapeHtml, magicLinkEmail } from "./magic-link.ts";
import { isPermanentStatus, sendEmail } from "./send.ts";

describe("magicLinkEmail", () => {
  it("puts the link in both parts", () => {
    const url = "https://app.example/api/auth/magic-link/verify?token=abc&callbackURL=%2Fdashboard";
    const email = magicLinkEmail(url);
    expect(email.text).toContain(url);
    expect(email.html).toContain(`href="${escapeHtml(url)}"`);
    expect(email.html).toContain("&amp;callbackURL");
  });

  it("escapes markup in the link", () => {
    const email = magicLinkEmail('https://x.example/"><script>alert(1)</script>');
    expect(email.html).not.toContain("<script>");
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
    ...magicLinkEmail("https://x.example/"),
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
});

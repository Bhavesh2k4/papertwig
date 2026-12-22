import { Webhook } from "standardwebhooks";
import { describe, expect, it } from "vitest";
import type { FormDefinition } from "./form.ts";
import {
  isPublicAddress,
  newWebhookSecret,
  nextWebhookAttempt,
  WEBHOOK_MAX_ATTEMPTS,
  WebhookFormInput,
  WebhookFormsInput,
  WebhookSecret,
  webhookBody,
  webhookHeaders,
  webhookUrl,
} from "./webhook.ts";
import { WEBHOOK_FORMS_MAX, WEBHOOK_URL_MAX } from "./webhook-rules.ts";

describe("webhookUrl", () => {
  it.each([
    "https://example.com/hooks",
    "https://receiver.example.org/hooks/in/?x=1",
    "https://EXAMPLE.com./a",
    "https://8.8.8.8/hook",
    "https://[2606:4700:4700::1111]/hook",
  ])("accepts %s", (url) => {
    expect(webhookUrl(url)).not.toBeNull();
  });

  it.each([
    ["http", "http://example.com/hooks"],
    ["another port", "https://example.com:8443/hooks"],
    ["port 444", "https://example.com:444/"],
    ["credentials", "https://user:pass@example.com/"],
    ["a fragment", "https://example.com/#x"],
    ["an empty fragment", "https://example.com/#"],
    ["not a URL", "example.com/hooks"],
    ["empty", "  "],
    ["localhost", "https://localhost/"],
    ["a localhost subdomain", "https://api.localhost/"],
    [".local", "https://printer.local/"],
    [".internal", "https://metadata.google.internal/"],
    ["home.arpa", "https://nas.home.arpa/"],
    ["a single label", "https://intranet/"],
    ["our app", "https://papertwig.com/api"],
    ["our pages", "https://acme.papertwig.link/"],
    ["loopback", "https://127.0.0.1/"],
    ["loopback in hex", "https://0x7f.0.0.1/"],
    ["loopback as one number", "https://2130706433/"],
    ["loopback in octal", "https://0177.0.0.1/"],
    ["short loopback", "https://127.1/"],
    ["private 10/8", "https://10.1.2.3/"],
    ["private 172.16/12", "https://172.31.255.255/"],
    ["private 192.168/16", "https://192.168.0.1/"],
    ["link-local metadata", "https://169.254.169.254/latest/meta-data"],
    ["CGNAT", "https://100.64.0.1/"],
    ["this network", "https://0.0.0.0/"],
    ["IPv6 loopback", "https://[::1]/"],
    ["IPv6 unspecified", "https://[::]/"],
    ["IPv4-mapped loopback", "https://[::ffff:127.0.0.1]/"],
    ["IPv4-mapped public", "https://[::ffff:8.8.8.8]/"],
    ["IPv6 unique local", "https://[fd00::1]/"],
    ["IPv6 link-local", "https://[fe80::1]/"],
    ["NAT64", "https://[64:ff9b::7f00:1]/"],
  ])("refuses %s", (_name, url) => {
    expect(webhookUrl(url)).toBeNull();
  });

  it("accepts port 443 written out (the parser drops it)", () => {
    expect(webhookUrl("https://example.com:443/a")?.href).toBe("https://example.com/a");
  });

  it("refuses an address over the length limit", () => {
    const base = "https://example.com/";
    expect(webhookUrl(base + "a".repeat(WEBHOOK_URL_MAX - base.length))).not.toBeNull();
    expect(webhookUrl(base + "a".repeat(WEBHOOK_URL_MAX - base.length + 1))).toBeNull();
  });
});

describe("isPublicAddress", () => {
  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "172.32.0.1",
    "192.169.0.1",
    "2606:4700::1111",
    "2a00:1450:4001::200e",
  ])("public: %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });

  it.each([
    "127.0.0.1",
    "10.0.0.1",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.127.255.255",
    "198.18.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "192.0.2.1",
    "::1",
    "::",
    "::ffff:10.0.0.1",
    "::ffff:7f00:1",
    "fc00::1",
    "fe80::1%eth0",
    "ff02::1",
    "2001:db8::1",
    "2001::1",
    "2002:7f00:1::1",
    "3fff::1",
    "1.2.3",
    "1.2.3.256",
    "not an ip",
    "1:2:3:4:5:6:7:8:9",
    "2001::db8::1",
  ])("not public: %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
});

describe("retries", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  it("waits 1, 5 and 30 minutes, then 2 and 8 hours, then stops", () => {
    const waits = [1, 2, 3, 4, 5].map(
      (n) => ((nextWebhookAttempt(n, now)?.getTime() ?? 0) - now.getTime()) / 60_000,
    );
    expect(waits).toEqual([1, 5, 30, 120, 480]);
    expect(nextWebhookAttempt(WEBHOOK_MAX_ATTEMPTS, now)).toBeNull();
    expect(WEBHOOK_MAX_ATTEMPTS).toBe(6);
  });
});

describe("signing", () => {
  it("makes a secret in the Standard Webhooks format, different each time", () => {
    const a = newWebhookSecret();
    expect(WebhookSecret.safeParse(a).success).toBe(true);
    expect(newWebhookSecret()).not.toBe(a);
  });

  it("signs so the reference library verifies it, and not with another secret", () => {
    const secret = newWebhookSecret();
    const body = JSON.stringify({ hello: "world" });
    const headers = webhookHeaders(secret, "msg_1", new Date(), body);
    expect(new Webhook(secret).verify(body, headers)).toEqual({ hello: "world" });
    expect(() => new Webhook(newWebhookSecret()).verify(body, headers)).toThrow();
    expect(() => new Webhook(secret).verify(`${body} `, headers)).toThrow();
  });
});

describe("webhookBody", () => {
  const definition: FormDefinition = {
    layout: "single",
    questions: [
      { id: "name", type: "short_text", label: "Name", required: false },
      {
        id: "plan",
        type: "single_choice",
        label: "Plan",
        required: false,
        options: [
          { id: "a", label: "Basic" },
          { id: "b", label: "Team" },
        ],
      },
      {
        id: "cv",
        type: "file_upload",
        label: "CV",
        required: false,
        maxFiles: 2,
        maxFileBytes: 1024,
        kinds: ["pdf"],
      },
      { id: "notes", type: "long_text", label: "Notes", required: false },
    ],
  } as FormDefinition;

  it("lists every question with its stored value and text, hidden fields and files", () => {
    const body = JSON.parse(
      webhookBody({
        id: "r1",
        createdAt: new Date("2026-12-14T10:00:00Z"),
        formId: "f1",
        formName: "Apply",
        definition,
        answers: { name: "=Ann", plan: "b", cv: ["u1"] },
        hidden: { source: "ad" },
        files: [{ id: "u1", name: "cv.pdf", size: 10, contentType: "application/pdf" }],
      }),
    );
    expect(body.type).toBe("form.response.created");
    expect(body.timestamp).toBe("2026-12-14T10:00:00.000Z");
    expect(body.data.form).toEqual({ id: "f1", name: "Apply" });
    expect(body.data.response.answers).toEqual([
      { id: "name", label: "Name", type: "short_text", value: "=Ann", text: "=Ann" },
      { id: "plan", label: "Plan", type: "single_choice", value: "b", text: "Team" },
      { id: "cv", label: "CV", type: "file_upload", value: ["u1"], text: "cv.pdf" },
      { id: "notes", label: "Notes", type: "long_text", value: null, text: "" },
    ]);
    expect(body.data.response.hidden).toEqual({ source: "ad" });
    expect(body.data.response.files).toEqual([
      { id: "u1", name: "cv.pdf", size: 10, contentType: "application/pdf" },
    ]);
  });
});

describe("choosing forms", () => {
  const id = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
  const formId = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c";

  const events = ["form.response.created"];

  it("takes all forms or a list of form ids, within the cap", () => {
    expect(WebhookFormsInput.safeParse({ id, events, allForms: true, formIds: [] }).success).toBe(
      true,
    );
    expect(
      WebhookFormsInput.safeParse({ id, events, allForms: false, formIds: [formId] }).success,
    ).toBe(true);
    const many = Array.from({ length: WEBHOOK_FORMS_MAX + 1 }, () => formId);
    expect(
      WebhookFormsInput.safeParse({ id, events, allForms: false, formIds: many }).success,
    ).toBe(false);
    expect(
      WebhookFormsInput.safeParse({ id, events, allForms: false, formIds: ["x"] }).success,
    ).toBe(false);
    expect(
      WebhookFormsInput.safeParse({ id: "x", events, allForms: true, formIds: [] }).success,
    ).toBe(false);
  });

  it("takes at least one known event, in the dashboard's order, once each", () => {
    const parse = (events: unknown) =>
      WebhookFormsInput.safeParse({ id, events, allForms: true, formIds: [] });
    expect(
      parse(["feedback.post.published", "form.response.created", "feedback.post.published"]).data
        ?.events,
    ).toEqual(["form.response.created", "feedback.post.published"]);
    expect(parse([]).success).toBe(false);
    expect(parse(["feedback.vote.created"]).success).toBe(false);
    expect(parse(undefined).success).toBe(false);
  });

  it("takes one form in or out", () => {
    expect(WebhookFormInput.safeParse({ id, formId, on: false }).success).toBe(true);
    expect(WebhookFormInput.safeParse({ id, formId, on: "false" }).success).toBe(false);
    expect(WebhookFormInput.safeParse({ id, formId: "nope", on: true }).success).toBe(false);
  });
});

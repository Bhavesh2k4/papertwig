import type { FormDefinition } from "@papertwig/core";
import { feedbackWebhookBody } from "@papertwig/core/feedback-webhook";
import { newWebhookSecret, webhookBody, webhookHeaders } from "@papertwig/core/webhook";
import { describe, expect, it } from "vitest";
import example from "./example-body.json" with { type: "json" };
import feedback from "./feedback-example-body.json" with { type: "json" };
import { verifyWebhook } from "./verify-webhook.ts";
import { readWebhook } from "./verify-with-library.ts";

// The docs show these files as they are (src/content/docs/webhooks), so these tests keep
// them true: the example body is what we send for that response, and the verify example
// accepts our own signature and nothing else.

describe("example webhook body", () => {
  it("is exactly what Papertwig sends for that response", () => {
    const definition = {
      layout: "single",
      questions: [
        { id: "q1", type: "short_text", label: "What's your name?", required: true },
        { id: "q2", type: "email", label: "What's your email?", required: true },
        {
          id: "q3",
          type: "single_choice",
          label: "What is it about?",
          required: false,
          options: [
            { id: "o1", label: "Support" },
            { id: "o2", label: "Pricing" },
          ],
        },
        { id: "q4", type: "long_text", label: "Anything else?", required: false },
      ],
    } as FormDefinition;
    const sent = webhookBody({
      id: example.data.response.id,
      createdAt: new Date(example.data.response.createdAt),
      formId: example.data.form.id,
      formName: example.data.form.name,
      definition,
      answers: { q1: "Sam Example", q2: "sam@example.com", q3: "o2" },
      hidden: { source: "newsletter" },
      files: [],
    });
    expect(JSON.parse(sent)).toEqual(example);
  });

  it("is exactly what Papertwig sends for that idea's status change", () => {
    const { project, idea, from, to } = feedback.data;
    const sent = feedbackWebhookBody({
      event: "feedback.idea.status_changed",
      at: new Date(feedback.timestamp),
      project,
      idea: { ...idea, status: "planned", createdAt: new Date(idea.createdAt) },
      from: "open",
      to: "planned",
    });
    expect(JSON.parse(sent)).toEqual(feedback);
    expect([from, to]).toEqual(["open", "planned"]);
  });
});

describe("verifyWebhook (docs example)", () => {
  const secret = newWebhookSecret();
  const body = JSON.stringify(example);
  const sentAt = new Date("2026-12-16T09:30:00Z");
  const now = sentAt.getTime() / 1000;
  const signed = webhookHeaders(secret, crypto.randomUUID(), sentAt, body);
  const headers = {
    id: signed["webhook-id"] ?? null,
    timestamp: signed["webhook-timestamp"] ?? null,
    signature: signed["webhook-signature"] ?? null,
  };

  it("accepts Papertwig's signature", () => {
    expect(verifyWebhook(secret, headers, body, now)).toBe(true);
    expect(verifyWebhook(secret, headers, body, now + 299)).toBe(true);
  });

  it("accepts it among several signatures", () => {
    const signature = `v1,AAAA ${headers.signature}`;
    expect(verifyWebhook(secret, { ...headers, signature }, body, now)).toBe(true);
  });

  it("refuses a changed body, another secret or another id", () => {
    expect(verifyWebhook(secret, headers, body.replace("Sam", "Max"), now)).toBe(false);
    expect(verifyWebhook(newWebhookSecret(), headers, body, now)).toBe(false);
    expect(verifyWebhook(secret, { ...headers, id: "other" }, body, now)).toBe(false);
  });

  it("refuses a timestamp more than five minutes away", () => {
    expect(verifyWebhook(secret, headers, body, now + 301)).toBe(false);
    expect(verifyWebhook(secret, headers, body, now - 301)).toBe(false);
  });

  it("refuses missing or malformed headers", () => {
    expect(verifyWebhook(secret, { ...headers, signature: null }, body, now)).toBe(false);
    expect(verifyWebhook(secret, { ...headers, timestamp: "soon" }, body, now)).toBe(false);
    expect(verifyWebhook(secret, { ...headers, signature: "v2,abc" }, body, now)).toBe(false);
  });
});

describe("readWebhook (docs example with the standardwebhooks library)", () => {
  const secret = newWebhookSecret();
  const body = JSON.stringify(example);
  const request = (headers: Record<string, string>) =>
    new Request("https://example.com/hooks", { method: "POST", headers, body });

  it("returns the event for Papertwig's signature", () => {
    const headers = webhookHeaders(secret, crypto.randomUUID(), new Date(), body);
    expect(readWebhook(secret, request(headers), body)).toEqual(example);
  });

  it("throws for another secret or a changed body", () => {
    const headers = webhookHeaders(secret, crypto.randomUUID(), new Date(), body);
    expect(() => readWebhook(newWebhookSecret(), request(headers), body)).toThrow();
    expect(() => readWebhook(secret, request(headers), body.replace("Sam", "Max"))).toThrow();
  });
});

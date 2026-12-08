import { describe, expect, it } from "vitest";
import { hyperdriveId, outboxQueue, snapshotsKvId } from "./resources.ts";

describe("hyperdriveId", () => {
  it("gives preview and production different databases", () => {
    expect(hyperdriveId("preview")).not.toBe(hyperdriveId("production"));
    expect(hyperdriveId("preview")).toMatch(/^[0-9a-f]{32}$/);
    expect(hyperdriveId("production")).toMatch(/^[0-9a-f]{32}$/);
  });

  it("throws on an unknown mode", () => {
    expect(() => hyperdriveId("prod")).toThrow(/Unknown build mode/);
  });
});

describe("outboxQueue", () => {
  it("names the queues per mode", () => {
    expect(outboxQueue("production")).toEqual({
      name: "papertwig-outbox",
      deadLetter: "papertwig-outbox-dlq",
    });
    expect(outboxQueue("preview")).toEqual({
      name: "papertwig-outbox-preview",
      deadLetter: "papertwig-outbox-preview-dlq",
    });
    expect(outboxQueue(undefined).name).toBe("papertwig-outbox");
  });
});

describe("snapshotsKvId", () => {
  it("gives preview and production different namespaces", () => {
    expect(snapshotsKvId("preview")).not.toBe(snapshotsKvId("production"));
    expect(snapshotsKvId("preview")).toMatch(/^[0-9a-f]{32}$/);
    expect(snapshotsKvId("production")).toMatch(/^[0-9a-f]{32}$/);
    expect(() => snapshotsKvId("prod")).toThrow(/Unknown build mode/);
  });
});

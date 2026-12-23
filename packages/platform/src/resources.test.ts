import { describe, expect, it } from "vitest";
import {
  customDomainTarget,
  customHostnamesZone,
  eventsRateLimitNamespace,
  formEventsDataset,
  hyperdriveId,
  mcpRateLimitNamespace,
  outboxQueue,
  snapshotsKvId,
  submitRateLimitNamespace,
  uploadRateLimitNamespace,
  uploadsBucket,
} from "./resources.ts";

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

describe("uploadsBucket and uploadRateLimitNamespace", () => {
  it("keep preview and production apart", () => {
    expect(uploadsBucket("production")).toBe("papertwig-uploads");
    expect(uploadsBucket("preview")).toBe("papertwig-uploads-preview");
    expect(uploadRateLimitNamespace("preview")).not.toBe(uploadRateLimitNamespace("production"));
    expect(() => uploadsBucket("prod")).toThrow(/Unknown build mode/);
    expect(() => uploadRateLimitNamespace("prod")).toThrow(/Unknown build mode/);
  });
});

describe("submitRateLimitNamespace", () => {
  it("keeps preview and production apart, and apart from uploads", () => {
    expect(submitRateLimitNamespace("preview")).not.toBe(submitRateLimitNamespace("production"));
    for (const mode of ["preview", "production"]) {
      expect(submitRateLimitNamespace(mode)).not.toBe(uploadRateLimitNamespace(mode));
      expect(submitRateLimitNamespace(mode)).not.toBe(
        uploadRateLimitNamespace(mode === "preview" ? "production" : "preview"),
      );
    }
    expect(() => submitRateLimitNamespace("prod")).toThrow(/Unknown build mode/);
  });
});

describe("form analytics resources", () => {
  it("keep preview and production apart, apart from the other limits", () => {
    expect(formEventsDataset("production")).toBe("papertwig_form_events");
    expect(formEventsDataset("preview")).toBe("papertwig_form_events_preview");
    expect(formEventsDataset("development")).toBe("papertwig_form_events");
    expect(eventsRateLimitNamespace("preview")).not.toBe(eventsRateLimitNamespace("production"));
    const others = ["preview", "production"].flatMap((m) => [
      uploadRateLimitNamespace(m),
      submitRateLimitNamespace(m),
    ]);
    for (const m of ["preview", "production"]) {
      expect(others).not.toContain(eventsRateLimitNamespace(m));
    }
    expect(() => formEventsDataset("prod")).toThrow(/Unknown build mode/);
    expect(() => eventsRateLimitNamespace("prod")).toThrow(/Unknown build mode/);
  });
});

describe("customHostnamesZone", () => {
  it("gives preview its own zone, so it never shares production's custom hostnames", () => {
    expect(customHostnamesZone("production")).toBe("papertwig.link");
    expect(customHostnamesZone("preview")).toBe("papertwigstg.page");
    expect(customDomainTarget("production")).toBe("customers.papertwig.link");
    expect(customDomainTarget("preview")).toBe("customers.papertwigstg.page");
    expect(() => customHostnamesZone("prod")).toThrow(/Unknown build mode/);
  });
});

describe("mcpRateLimitNamespace", () => {
  it("gives each plan and mode its own namespace, apart from every other limit", () => {
    const modes = ["preview", "production"];
    const mcp = modes.flatMap((m) => [
      mcpRateLimitNamespace(m, "starter"),
      mcpRateLimitNamespace(m, "pro"),
    ]);
    const others = modes.flatMap((m) => [
      uploadRateLimitNamespace(m),
      submitRateLimitNamespace(m),
      eventsRateLimitNamespace(m),
    ]);
    expect(new Set(mcp).size).toBe(4);
    for (const id of mcp) expect(others).not.toContain(id);
    expect(() => mcpRateLimitNamespace("prod", "pro")).toThrow(/Unknown build mode/);
  });
});

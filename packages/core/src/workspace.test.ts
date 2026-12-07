import { describe, expect, it } from "vitest";
import {
  buildExport,
  canManageWorkspace,
  deleteConfirmed,
  exportFileName,
  RenameWorkspaceInput,
  UpdateProfileInput,
  type WorkspaceRecords,
} from "./workspace.ts";

const at = new Date("2026-12-07T10:00:00.000Z");

const records: WorkspaceRecords = {
  workspace: { id: "ws-1", name: "Acme", createdAt: at },
  members: [{ name: "Ada", email: "ada@example.test", role: "owner", joinedAt: at }],
  projects: [{ id: "p-1", name: "Launch", slug: "launch", createdAt: at }],
  usage: [{ metric: "responses", period: "2026-12", count: 3 }],
};

describe("names", () => {
  for (const schema of [RenameWorkspaceInput, UpdateProfileInput]) {
    it("trims, and refuses empty, whitespace only and over 60 characters", () => {
      expect(schema.parse({ name: "  Acme  " })).toEqual({ name: "Acme" });
      expect(schema.safeParse({ name: "" }).success).toBe(false);
      expect(schema.safeParse({ name: "   " }).success).toBe(false);
      expect(schema.safeParse({ name: "a".repeat(60) }).success).toBe(true);
      expect(schema.safeParse({ name: "a".repeat(61) }).success).toBe(false);
      expect(schema.parse({ name: "Ünïcode 🐦 עברית" }).name).toBe("Ünïcode 🐦 עברית");
    });
  }
});

describe("canManageWorkspace", () => {
  it("allows only the owner", () => {
    expect(canManageWorkspace("owner")).toBe(true);
    expect(canManageWorkspace("admin")).toBe(false);
    expect(canManageWorkspace("member")).toBe(false);
    expect(canManageWorkspace("")).toBe(false);
  });
});

describe("deleteConfirmed", () => {
  it("needs the exact name, ignoring outer spaces", () => {
    expect(deleteConfirmed("Acme", "Acme")).toBe(true);
    expect(deleteConfirmed("  Acme ", "Acme")).toBe(true);
    expect(deleteConfirmed("acme", "Acme")).toBe(false);
    expect(deleteConfirmed("", "Acme")).toBe(false);
  });
});

describe("buildExport", () => {
  it("has exactly the listed fields and ISO dates", () => {
    const data = buildExport(records, "free", at);
    expect(data).toEqual({
      exportedAt: "2026-12-07T10:00:00.000Z",
      workspace: { id: "ws-1", name: "Acme", plan: "free", createdAt: "2026-12-07T10:00:00.000Z" },
      members: [
        { name: "Ada", email: "ada@example.test", role: "owner", joinedAt: at.toISOString() },
      ],
      projects: [
        {
          id: "p-1",
          name: "Launch",
          address: "launch.papertwig.link",
          createdAt: at.toISOString(),
        },
      ],
      usage: [{ metric: "responses", period: "2026-12", count: 3 }],
    });
  });
});

describe("exportFileName", () => {
  it("names the file by day", () => {
    expect(exportFileName(at)).toBe("papertwig-export-2026-12-07.json");
  });
});

import Papa from "papaparse";
import { describe, expect, it } from "vitest";
import {
  buildExport,
  canManageWorkspace,
  deleteConfirmed,
  ExportQuery,
  exportCsv,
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

const parse = (csv: string) =>
  Papa.parse<string[]>(csv.replace(/^\uFEFF/, ""), { skipEmptyLines: true }).data;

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

describe("exportCsv", () => {
  const data = buildExport(records, "free", at);
  const row = { id: "p-1", name: "Launch", address: "launch.papertwig.link", createdAt: "" };

  it("writes a header and one row per record, with a byte order mark", () => {
    const csv = exportCsv(data, "projects");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(parse(csv)).toEqual([
      ["id", "name", "address", "createdAt"],
      ["p-1", "Launch", "launch.papertwig.link", at.toISOString()],
    ]);
  });

  it("writes the header for an empty table, and ends every file with CRLF", () => {
    const empty = exportCsv({ ...data, usage: [] }, "usage");
    expect(empty).toBe("\uFEFFmetric,period,count\r\n");
    expect(exportCsv(data, "usage")).toBe("\uFEFFmetric,period,count\r\nresponses,2026-12,3\r\n");
  });

  it("escapes formula starts, including one followed by a line break", () => {
    const names = ["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx", "\rx", "=HYPERLINK(1)\nmore", "ok"];
    const projects = names.map((name, i) => ({ ...row, id: `p-${i}`, name }));
    const rows = parse(exportCsv({ ...data, projects }, "projects")).slice(1);
    expect(rows.map((r) => r[1])).toEqual([...names.slice(0, 7).map((n) => `'${n}`), "ok"]);
  });

  it("quotes commas, quotes and line breaks", () => {
    const projects = [{ ...row, name: 'A, "B"\nC' }];
    expect(parse(exportCsv({ ...data, projects }, "projects"))[1]?.[1]).toBe('A, "B"\nC');
  });
});

describe("ExportQuery and file names", () => {
  it("accepts json, and csv with a known table only", () => {
    expect(ExportQuery.safeParse({ format: "json" }).success).toBe(true);
    expect(ExportQuery.safeParse({ format: "csv", table: "members" }).success).toBe(true);
    expect(ExportQuery.safeParse({ format: "csv", table: "user" }).success).toBe(false);
    expect(ExportQuery.safeParse({ format: "csv" }).success).toBe(false);
    expect(ExportQuery.safeParse({ format: "xml" }).success).toBe(false);
  });

  it("names files by day", () => {
    expect(exportFileName({ format: "json" }, at)).toBe("papertwig-export-2026-12-07.json");
    expect(exportFileName({ format: "csv", table: "usage" }, at)).toBe(
      "papertwig-usage-2026-12-07.csv",
    );
  });
});

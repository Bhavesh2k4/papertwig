import Papa from "papaparse";
import { z } from "zod";
import type { PlanKey } from "./plans.ts";
import { NAME_MAX, projectHost } from "./project-rules.ts";

// Settings rules (Phase 2 slice 5): profile and workspace names, who may manage a
// workspace, and the shape of a workspace export.

export const WORKSPACE_ERRORS = {
  notAllowed: "Only the workspace owner can do this.",
  confirmMismatch: "Type the workspace name exactly as shown to confirm.",
} as const;

const Name = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer.`);

export const RenameWorkspaceInput = z.object({ name: Name });
export const UpdateProfileInput = z.object({ name: Name });

// Renaming, exporting and deleting a workspace. Only owners exist until invites, but the
// rule is written now so a later "member" role cannot delete a workspace by default.
export function canManageWorkspace(role: string): boolean {
  return role === "owner";
}

// Deleting asks the person to type the workspace's name, checked again on the server.
export function deleteConfirmed(typed: string, workspaceName: string): boolean {
  return typed.trim() === workspaceName.trim();
}

// What the database returns for an export, before it is shaped for the file.
export type WorkspaceRecords = {
  workspace: { id: string; name: string; createdAt: Date };
  members: { name: string; email: string; role: string; joinedAt: Date }[];
  projects: { id: string; name: string; slug: string; createdAt: Date }[];
  usage: { metric: string; period: string; count: number }[];
};

export type WorkspaceExport = {
  exportedAt: string;
  workspace: { id: string; name: string; plan: PlanKey; createdAt: string };
  members: { name: string; email: string; role: string; joinedAt: string }[];
  projects: { id: string; name: string; address: string; createdAt: string }[];
  usage: { metric: string; period: string; count: number }[];
};

export function buildExport(records: WorkspaceRecords, plan: PlanKey, now: Date): WorkspaceExport {
  const { workspace, members, projects, usage } = records;
  return {
    exportedAt: now.toISOString(),
    workspace: { ...workspace, plan, createdAt: workspace.createdAt.toISOString() },
    members: members.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() })),
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      address: projectHost(p.slug),
      createdAt: p.createdAt.toISOString(),
    })),
    usage: usage.map((u) => ({ ...u })),
  };
}

export const EXPORT_TABLES = ["members", "projects", "usage"] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number];

export const ExportQuery = z.discriminatedUnion("format", [
  z.object({ format: z.literal("json") }),
  z.object({ format: z.literal("csv"), table: z.enum(EXPORT_TABLES) }),
]);
export type ExportQuery = z.infer<typeof ExportQuery>;

const CSV_COLUMNS = {
  members: ["name", "email", "role", "joinedAt"],
  projects: ["id", "name", "address", "createdAt"],
  usage: ["metric", "period", "count"],
} as const satisfies Record<ExportTable, readonly string[]>;

// A cell starting with one of these can run as a formula in a spreadsheet. papaparse's
// own rule (`^[=+\-@\t\r].*$`) misses a value with a line break after the sign, so we
// pass a stricter one. It prefixes such cells with a single quote.
const FORMULA_START = /^[=+\-@\t\r]/;

// One table as CSV, with the header row even when there are no rows, and every line ended
// by CRLF (papaparse ends only an empty table with one). The byte order mark makes Excel
// read the file as UTF-8.
export function exportCsv(data: WorkspaceExport, table: ExportTable): string {
  const fields: readonly string[] = CSV_COLUMNS[table];
  const rows: readonly Record<string, string | number>[] = data[table];
  const csv = Papa.unparse(
    { fields: [...fields], data: rows.map((row) => fields.map((f) => row[f] ?? "")) },
    { escapeFormulae: FORMULA_START, newline: "\r\n" },
  );
  return `\uFEFF${csv.endsWith("\r\n") ? csv : `${csv}\r\n`}`;
}

// papertwig-export-2026-12-07.json, papertwig-projects-2026-12-07.csv
export function exportFileName(query: ExportQuery, now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return query.format === "json"
    ? `papertwig-export-${day}.json`
    : `papertwig-${query.table}-${day}.csv`;
}

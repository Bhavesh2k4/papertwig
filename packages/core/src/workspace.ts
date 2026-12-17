import { z } from "zod";
import { type PagesSite, pagesHost } from "./pages-url.ts";
import type { PlanKey } from "./plans.ts";
import { NAME_MAX } from "./project-rules.ts";

// Settings rules (Phase 2 slice 5): profile and workspace names, who may manage a
// workspace, and the shape of a workspace export.

export const WORKSPACE_ERRORS = {
  notAllowed: "Only the workspace owner can do this.",
  memberGone: "That person is no longer in this workspace. Reload the page.",
  confirmMismatch: "Type the workspace name exactly as shown to confirm.",
} as const;

const Name = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(NAME_MAX, `Use ${NAME_MAX} characters or fewer.`);

export const RenameWorkspaceInput = z.object({ name: Name });
export const CreateWorkspaceInput = z.object({ name: Name });

// Shown when the account owns as many workspaces as its plan allows, or more after a
// downgrade (Phase 6b slice 2).
export function workspaceLimitMessage(limit: number, owned: number): string {
  const plural = (n: number) => `${n} workspace${n === 1 ? "" : "s"}`;
  return `Your plan allows ${plural(limit)} and you own ${owned}. Delete one, or change your plan, to make another.`;
}
export const UpdateProfileInput = z.object({ name: Name });

// A user's name and image can also arrive through Better Auth's own routes (its
// /update-user endpoint, a Google profile), so lib/auth.ts checks them with these too.

export const PROFILE_IMAGE_MAX = 2048;

// No image, or an https URL of sensible length (Google's photo). Anything else is refused.
export function isProfileImage(value: unknown): value is string | null {
  if (value === null) return true;
  if (typeof value !== "string" || value.length > PROFILE_IMAGE_MAX) return false;
  return URL.parse(value)?.protocol === "https:";
}

// The name a new account starts with: trimmed and cut to fit, so an odd Google profile
// never blocks sign-up. A cut never leaves half of an emoji behind.
export function newAccountName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .slice(0, NAME_MAX)
    .replace(/[\uD800-\uDBFF]$/, "");
}

// What only the workspace's owner may do (owner, 2026-12-17; Phase 6b slice 3a): billing
// and the plan, exports (the workspace's, a form's responses, a waitlist), deleting
// anything (the workspace, projects, forms, responses, waitlist entries), renaming the
// workspace, people (invites, removing), custom domains and webhooks. A member creates and
// edits projects and forms, publishes, and reads responses. Every action and route on the
// list checks this on the server; screens also hide what a member cannot use.
export function canManageWorkspace(role: string): boolean {
  return role === "owner";
}

/** "just you", "2 people": beside the plan in the workspace menu. */
export function peopleLabel(count: number): string {
  return count <= 1 ? "just you" : `${count} people`;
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
  forms: FormRecord[];
  formVersions: FormVersionRecord[];
  usage: { metric: string; period: string; count: number }[];
};

/** A published version: frozen when the owner published it (Phase 3 slice 5). */
type FormVersionRecord = {
  id: string;
  formId: string;
  number: number;
  schema: unknown;
  createdAt: Date;
};

type FormRecord = {
  id: string;
  projectId: string;
  name: string;
  slug: string;
  status: string;
  draft: unknown;
  publishedVersionId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type WorkspaceExport = {
  exportedAt: string;
  workspace: { id: string; name: string; plan: PlanKey; createdAt: string };
  members: { name: string; email: string; role: string; joinedAt: string }[];
  projects: { id: string; name: string; address: string; createdAt: string }[];
  forms: (Omit<FormRecord, "createdAt" | "updatedAt"> & { createdAt: string; updatedAt: string })[];
  formVersions: (Omit<FormVersionRecord, "createdAt"> & { createdAt: string })[];
  usage: { metric: string; period: string; count: number }[];
};

export function buildExport(
  records: WorkspaceRecords,
  plan: PlanKey,
  now: Date,
  site: PagesSite,
): WorkspaceExport {
  const { workspace, members, projects, forms, formVersions, usage } = records;
  return {
    exportedAt: now.toISOString(),
    workspace: { ...workspace, plan, createdAt: workspace.createdAt.toISOString() },
    members: members.map((m) => ({ ...m, joinedAt: m.joinedAt.toISOString() })),
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      address: pagesHost(site, p.slug),
      createdAt: p.createdAt.toISOString(),
    })),
    forms: forms.map((f) => ({
      ...f,
      createdAt: f.createdAt.toISOString(),
      updatedAt: f.updatedAt.toISOString(),
    })),
    formVersions: formVersions.map((v) => ({ ...v, createdAt: v.createdAt.toISOString() })),
    usage: usage.map((u) => ({ ...u })),
  };
}

// papertwig-export-2026-12-07.json
export function exportFileName(now: Date): string {
  return `papertwig-export-${now.toISOString().slice(0, 10)}.json`;
}

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { getTableName, is } from "drizzle-orm";
import { getTableConfig, index, PgTable, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { getProject } from "./project.ts";
import { organization } from "./schema/auth.ts";
import * as schema from "./schema/index.ts";

// The tenant guard's enforcement half (AGENTS.md: every tenant table has workspace_id;
// every query goes through a repository function whose first argument is workspaceId).
// Tables and repository modules are tenant by default: a new one is checked unless it is
// named below with a reason.

// Tables that belong to no single workspace.
const GLOBAL_TABLES = new Set([
  "user", // Better Auth: a person, may belong to several workspaces
  "session",
  "account",
  "verification",
  "rate_limit",
  "organization", // the workspace itself
  "member", // how a user finds their workspace (workspace.ts)
  "invitation", // Better Auth's, used for invites (organization_id, not workspace_id; invite.ts)
  "outbox", // workspace_id is null for auth.* topics; system functions read by row id
  "billing_customer", // the account pays (owner, 2026-12-16): one row per person, by session
  "subscription", // the account's plan, read for each workspace it owns (workspace.ts)
  "billing_event", // ids of the provider's webhook events handled; no person's data
  "account_usage", // the account's monthly counts (Phase 6b), by owner, beside usage_counter
  "mcp_call_daily", // MCP tool calls per owning account and day (Phase 8b), like account_usage
  // Better Auth's OAuth provider (Phase 8b): AI apps, their tokens and consents are the
  // person's, not a workspace's; the workspaces a connection reaches are
  // mcp_connection_workspace, a tenant table.
  "jwks",
  "oauth_client",
  "oauth_resource",
  "oauth_client_resource",
  "oauth_refresh_token",
  "oauth_access_token",
  "oauth_consent",
  "oauth_client_assertion",
]);

// Non-unique indexes on tenant tables that are global lookups, not led by workspace_id.
const GLOBAL_INDEXES = new Set([
  "upload_unattached_idx", // the jobs Worker's daily sweep of unattached files, all workspaces
  "waitlist_positions_due_idx", // the jobs Worker's minute task: changed waitlists, all workspaces
  "webhook_delivery_due_idx", // the jobs Worker's minute task: due webhook deliveries, all workspaces
  "webhook_delivery_created_idx", // the jobs Worker's daily cleanup of old deliveries, all workspaces
  "custom_domain_status_checked_idx", // the jobs Worker's custom domain check, all workspaces
  "vote_pending_idx", // the jobs Worker's hourly cleanup of votes never confirmed, all workspaces
  "voter_unconfirmed_idx", // the jobs Worker's hourly cleanup of voters never confirmed, all workspaces
  "email_code_sent_idx", // the jobs Worker's hourly cleanup of old email codes, all workspaces
  "comment_pending_idx", // the jobs Worker's hourly cleanup of comments never confirmed, all workspaces
  "testimonial_post_checked_idx", // the jobs Worker's daily look at Verified posts, all workspaces
  "testimonial_purchase_checked_idx", // the jobs Worker's look at payments behind testimonials, all workspaces
  "testimonial_invite_due_idx", // the jobs Worker's look for invites to send, all workspaces
  "mcp_connection_workspace_user_client_idx", // a person's ticks for an AI app, across workspaces
  "mcp_action_user_client_created_idx", // what an AI app changed for a person, across workspaces
]);

// Modules in packages/db/src that are not tenant repositories.
const GLOBAL_MODULES = new Set([
  "account.ts", // a resolved workspace's owner and the workspaces they own, to count limits
  "billing.ts", // the signed-in person's own billing rows (user is global), found from the session
  "custom-domain-check.ts", // jobs: domains due a check, all workspaces; each one's from its row
  "custom-domain-rules.ts", // a workspace's domain slots, for tenant and job code alike
  "extra-responses.ts", // pages and app: an account's responses past its plan's, from a resolved workspace
  "index.ts",
  "invite-accept.ts", // the invite link: the workspace comes from the token's invitation row
  "like.ts", // the ILIKE escape for search boxes; no queries
  "local.ts",
  "mcp.ts", // a person's AI app connections, which span workspaces; found from the session
  "migrate.ts",
  "outbox.ts", // system functions; insertOutbox still takes WorkspaceId | null first
  "changelog-copy.ts", // jobs and pages: the board being rebuilt, or the host's project
  "changelog-notice.ts", // jobs and pages: the outbox row's post, or the host's project
  "comment-copy.ts", // jobs and pages: the board being rebuilt, or the host's project
  "feedback-digest.ts", // jobs: the board being queued, then the outbox row's board
  "feedback-webhook.ts", // pages, app and jobs: the row the event changed, or the outbox row
  "held-email.ts", // jobs: accounts by owner, from the marked rows
  "email-code.ts", // pages and jobs: the form on the host's project or that project, or all workspaces for the cleanup
  "public-comment.ts", // pages and jobs: the host's project, or the outbox row's board
  "board-build.ts", // jobs and pages: the outbox row's board, or the host's project
  "wall-build.ts", // jobs, pages, billing: the outbox row's wall, the host's project, the caller's workspace
  "public-board.ts", // pages, jobs and billing: the host's project, the outbox row's board, the account
  "public-form.ts", // public pages and jobs: the workspace comes from the host's project
  "public-submission.ts", // public pages: the workspace comes from the host's project
  "public-invite.ts", // pages: the workspace comes from the host's project
  "public-testimonial.ts", // pages: the workspace comes from the host's project
  "public-upload.ts", // public pages and jobs: the workspace comes from the host's project
  "public-vote.ts", // pages and jobs: the host's project, or all workspaces for the cleanup
  "public-waitlist.ts", // public pages and jobs: the host's project, or the outbox row
  "public-waitlist-status.ts", // public pages: the entry the token finds on the host's project
  "purchase-check.ts", // jobs: testimonials whose payment is due a look, all workspaces; each one's from its row
  "release.ts", // jobs: accounts by owner, from the hidden responses, all their workspaces
  "remote.ts",
  "response-digest.ts", // jobs: workspaces from waiting responses; each job's from its outbox row
  "response-email.ts", // jobs: the response of the outbox row, in that row's workspace
  "responses-notice.ts", // jobs: accounts near their responses; each workspace from its owner
  "seed.ts",
  "signup-source.ts", // the signed-in user's own row (user is global), found from the session
  "stats-rollup.ts", // jobs: the hourly analytics rollup, all workspaces; each row's form checked
  "tenant.ts",
  "testimonial-check.ts", // jobs: Verified posts due a look, all workspaces; each one's from its row
  "testimonial-invite-send.ts", // jobs: invites due, all workspaces; each one's from its row or the outbox row
  "testimonial-release.ts", // jobs and app: the account of a stored row or of the caller's workspace
  "test-database.ts",
  "views-notice.ts", // jobs: workspaces near their views, all workspaces; each from its rows
  "waitlist-position.ts", // jobs: changed waitlists, all workspaces; each job's from its outbox row
  "webhook-delivery.ts", // jobs: the workspace of the outbox row or of the delivery row
  "workspace.ts", // finds the workspace by user; the only maker of a WorkspaceId
]);

// The only files allowed to cast a string to WorkspaceId.
const CAST_ALLOWED = new Set(["packages/db/src/workspace.ts"]);

const ROOT = join(import.meta.dirname, "../../..");
const SRC = import.meta.dirname;

function tableProblems(table: PgTable): string[] {
  const config = getTableConfig(table);
  const problems: string[] = [];
  const column = config.columns.find((c) => c.name === "workspace_id");
  if (!column) return [`${config.name}: no workspace_id column`];
  if (!column.notNull) problems.push(`${config.name}: workspace_id is nullable`);
  const fk = config.foreignKeys.find((f) => {
    const ref = f.reference();
    return ref.columns.length === 1 && ref.columns[0]?.name === "workspace_id";
  });
  if (!fk || getTableName(fk.reference().foreignTable) !== "organization") {
    problems.push(`${config.name}: workspace_id does not reference organization`);
  } else if (fk.onDelete !== "cascade") {
    problems.push(`${config.name}: workspace_id foreign key is not on delete cascade`);
  }
  for (const idx of config.indexes) {
    if (idx.config.unique) continue; // uniqueness rules and global lookups (ARCHITECTURE.md)
    if (GLOBAL_INDEXES.has(idx.config.name ?? "")) continue;
    const first = idx.config.columns[0];
    const name = first && "name" in first ? first.name : undefined;
    if (name !== "workspace_id") {
      problems.push(`${config.name}: index ${idx.config.name} does not start with workspace_id`);
    }
  }
  return problems;
}

function repositoryProblems(file: string, source: string): string[] {
  const problems: string[] = [];
  for (const m of source.matchAll(
    /export\s+(?:async\s+)?function\s+(\w+)\s*(?:<[^>]*>)?\(([^)]*)/g,
  )) {
    if (!/^\s*workspaceId\s*:\s*WorkspaceId\s*[,)]?/.test(m[2] ?? "")) {
      problems.push(`${file}: ${m[1]} does not take workspaceId: WorkspaceId first`);
    }
  }
  // Arrow or other function values would slip past the check above.
  for (const m of source.matchAll(
    /export\s+(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\(|function\b|\w+\s*=>)/g,
  )) {
    problems.push(`${file}: ${m[1]} is an exported function value; use a function declaration`);
  }
  return problems;
}

function castProblems(file: string, source: string): string[] {
  if (CAST_ALLOWED.has(file)) return [];
  return /\bas\s+WorkspaceId\b|<WorkspaceId>/.test(source) ? [`${file}: casts to WorkspaceId`] : [];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name))
    .map((e) => join(e.parentPath, e.name))
    .filter((p) => !/node_modules|\/dist\/|\/\.cloudflare\//.test(p));
}

function appAndPackageSources(): string[] {
  const top = (d: string) =>
    readdirSync(join(ROOT, d), { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => join(ROOT, d, e.name));
  const dirs = [
    ...top("apps").flatMap((a) => ["app", "lib", "src"].map((s) => join(a, s))),
    ...top("packages").map((p) => join(p, "src")),
  ];
  return dirs.flatMap((d) => {
    try {
      return sourceFiles(d);
    } catch {
      return []; // the folder does not exist in this app
    }
  });
}

describe("tenant tables", () => {
  const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable));

  it("finds the schema's tables", () => {
    expect(tables.map(getTableName)).toEqual(expect.arrayContaining(["project", "user", "outbox"]));
  });

  it("every table not listed as global is scoped by workspace", () => {
    const tenant = tables.filter((t) => !GLOBAL_TABLES.has(getTableName(t)));
    expect(tenant.length).toBeGreaterThan(0);
    expect(tenant.flatMap(tableProblems)).toEqual([]);
  });

  it("every global table name still exists (no stale exemptions)", () => {
    const names = new Set<string>(tables.map((t) => getTableName(t)));
    expect([...GLOBAL_TABLES].filter((n) => !names.has(n))).toEqual([]);
  });

  it("every global index name still exists (no stale exemptions)", () => {
    const names = new Set(
      tables.flatMap((t) => getTableConfig(t).indexes.map((i) => i.config.name)),
    );
    expect([...GLOBAL_INDEXES].filter((n) => !names.has(n))).toEqual([]);
  });

  it("catches a table without workspace_id, a loose reference and a bad index", () => {
    const noWs = pgTable("t1", { id: uuid("id").primaryKey() });
    const loose = pgTable(
      "t2",
      { id: uuid("id").primaryKey(), workspaceId: text("workspace_id"), at: text("at") },
      (t) => [index("t2_at_idx").on(t.at, t.workspaceId)],
    );
    const restrict = pgTable("t3", {
      id: uuid("id").primaryKey(),
      workspaceId: text("workspace_id")
        .notNull()
        .references(() => organization.id),
    });
    expect(tableProblems(noWs)).toEqual(["t1: no workspace_id column"]);
    expect(tableProblems(loose)).toEqual([
      "t2: workspace_id is nullable",
      "t2: workspace_id does not reference organization",
      "t2: index t2_at_idx does not start with workspace_id",
    ]);
    expect(tableProblems(restrict)).toEqual([
      "t3: workspace_id foreign key is not on delete cascade",
    ]);
  });
});

describe("tenant repositories", () => {
  const modules = readdirSync(SRC).filter(
    (f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !GLOBAL_MODULES.has(f),
  );

  it("finds the repository modules", () => {
    expect(modules).toContain("project.ts");
  });

  it("every exported function takes workspaceId: WorkspaceId first", () => {
    const problems = modules.flatMap((f) =>
      repositoryProblems(f, readFileSync(join(SRC, f), "utf8")),
    );
    expect(problems).toEqual([]);
  });

  it("every global module name still exists (no stale exemptions)", () => {
    const files = new Set(readdirSync(SRC));
    expect([...GLOBAL_MODULES].filter((f) => !files.has(f))).toEqual([]);
  });

  it("catches a function taking another argument first, or an exported arrow", () => {
    const src = [
      "export async function ok(workspaceId: WorkspaceId, db: Db) {}",
      "export async function byId(id: string, workspaceId: WorkspaceId) {}",
      "export function plain(workspaceId: string) {}",
      "export const arrow = async (workspaceId: WorkspaceId) => {};",
    ].join("\n");
    expect(repositoryProblems("x.ts", src)).toEqual([
      "x.ts: byId does not take workspaceId: WorkspaceId first",
      "x.ts: plain does not take workspaceId: WorkspaceId first",
      "x.ts: arrow is an exported function value; use a function declaration",
    ]);
  });
});

describe("WorkspaceId casts", () => {
  it("only workspace.ts makes a WorkspaceId", () => {
    const files = appAndPackageSources();
    expect(files.length).toBeGreaterThan(10);
    const problems = files.flatMap((p) => {
      const file = relative(ROOT, p);
      return castProblems(file, readFileSync(p, "utf8"));
    });
    expect(problems).toEqual([]);
  });

  it("catches a cast anywhere else", () => {
    expect(castProblems("apps/app/x.ts", "const id = input as WorkspaceId;")).toEqual([
      "apps/app/x.ts: casts to WorkspaceId",
    ]);
    expect(castProblems("packages/db/src/workspace.ts", "x as WorkspaceId")).toEqual([]);
  });

  it("a plain string is not a WorkspaceId", () => {
    type First = Parameters<typeof getProject>[0];
    // @ts-expect-error: an id from request input is a string, not a WorkspaceId
    const fromInput: First = "0193-from-a-form-field";
    expect(typeof fromInput).toBe("string");
  });
});

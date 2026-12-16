import type { DomainRemovePayload } from "@papertwig/core";
import { isLocked } from "@papertwig/core";
import type { DomainStatus } from "@papertwig/core/custom-domain";
import { and, asc, eq, inArray, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { connectedCount, domainLimits, isViolation } from "./custom-domain-rules.ts";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for custom domains (Phase 6 slice 6; core custom-domain.ts). Every
// dashboard function takes the workspace id first. The checks themselves run in the jobs
// Worker (custom-domain-check.ts), the only place with the Cloudflare token: adding,
// Check now and Reconnect queue a `domain.check` job, and removing queues `domain.remove`.

export type Domain = {
  id: string;
  projectId: string;
  hostname: string;
  token: string;
  status: DomainStatus;
  detail: string | null;
  checkedAt: Date | null;
  connectedAt: Date | null;
  createdAt: Date;
};

const columns = {
  id: customDomain.id,
  projectId: customDomain.projectId,
  hostname: customDomain.hostname,
  token: customDomain.token,
  status: customDomain.status,
  detail: customDomain.detail,
  checkedAt: customDomain.checkedAt,
  connectedAt: customDomain.connectedAt,
  createdAt: customDomain.createdAt,
};

/** Seconds between two Check now presses of one domain. */
export const CHECK_AGAIN_SECONDS = 30;

/** The workspace's domain slots on its plan (custom-domain-rules.ts), for its pages. */
export function workspaceDomainLimits(workspaceId: WorkspaceId, db: Db) {
  return domainLimits(db, workspaceId);
}

export async function projectDomain(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<Domain | null> {
  const [row] = await db
    .select(columns)
    .from(customDomain)
    .where(and(eq(customDomain.workspaceId, workspaceId), eq(customDomain.projectId, projectId)));
  return row ?? null;
}

/** The workspace's domains, oldest first. */
export async function listDomains(workspaceId: WorkspaceId, db: Db): Promise<Domain[]> {
  return db
    .select(columns)
    .from(customDomain)
    .where(eq(customDomain.workspaceId, workspaceId))
    .orderBy(asc(customDomain.createdAt), asc(customDomain.id));
}

export type DomainError = "not_found" | "has_domain" | "taken" | "limit" | "locked";
export type AddDomainResult =
  | { ok: true; domain: Domain; jobId: string }
  | { ok: false; error: DomainError; allowance?: number };

// One add or Reconnect at a time per workspace, so two cannot both take the last slot.
const lockWorkspace = (tx: Tx, workspaceId: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`domain.add:${workspaceId}`}, 0))`,
  );

/** The project's count of older projects, or null when it is not in this workspace. */
async function projectAge(tx: Tx, workspaceId: string, projectId: string) {
  const [row] = await tx
    .select({ older: olderProjects })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
  return row ? row.older : null;
}

/** Whether a name is already proven by some workspace (nobody else may take it then). */
async function provenElsewhere(db: Db | Tx, hostname: string, except?: string) {
  const [row] = await db
    .select({ id: customDomain.id })
    .from(customDomain)
    .where(
      and(
        eq(customDomain.hostname, hostname),
        ne(customDomain.status, "pending"),
        except ? ne(customDomain.id, except) : undefined,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * Claims `hostname` (core parseHostname's) for the project and queues its first check, in
 * case the records are in place already.
 */
export async function addDomain(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  input: { projectId: string; hostname: string },
): Promise<AddDomainResult> {
  try {
    return await db.transaction(async (tx): Promise<AddDomainResult> => {
      await lockWorkspace(tx, workspaceId);
      const older = await projectAge(tx, workspaceId, input.projectId);
      if (older === null) return { ok: false, error: "not_found" };
      const limits = await domainLimits(tx, workspaceId);
      if (isLocked(older, limits.projects)) return { ok: false, error: "locked" };
      if (await projectDomainId(tx, workspaceId, input.projectId, true)) {
        return { ok: false, error: "has_domain" };
      }
      if (await provenElsewhere(tx, input.hostname)) return { ok: false, error: "taken" };
      if ((await connectedCount(tx, workspaceId)) >= limits.allowance) {
        return { ok: false, error: "limit", allowance: limits.allowance };
      }
      const [domain] = await tx
        .insert(customDomain)
        .values({
          id: uuidv7(),
          workspaceId,
          projectId: input.projectId,
          hostname: input.hostname,
          token: crypto.randomUUID().replaceAll("-", ""),
        })
        .returning(columns);
      if (!domain) throw new Error("Domain insert returned no row");
      const { id: jobId } = await insertOutbox(workspaceId, tx, key, "domain.check", {
        domainId: domain.id,
      });
      return { ok: true, domain, jobId };
    });
  } catch (err) {
    if (isViolation(err, "custom_domain_project_unique")) return { ok: false, error: "has_domain" };
    if (isViolation(err, "custom_domain_workspace_hostname_unique")) {
      return { ok: false, error: "taken" };
    }
    throw err;
  }
}

/** Removes the project's domain; what it had at Cloudflare goes in a `domain.remove` job. */
export async function removeDomain(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
): Promise<{ ok: true; jobIds: string[] } | { ok: false; error: "not_found" }> {
  return db.transaction(async (tx) => {
    const job = await queueDomainCleanup(
      workspaceId,
      tx,
      key,
      eq(customDomain.projectId, projectId),
    );
    const rows = await tx
      .delete(customDomain)
      .where(and(eq(customDomain.workspaceId, workspaceId), eq(customDomain.projectId, projectId)))
      .returning({ id: customDomain.id });
    if (rows.length === 0) return { ok: false, error: "not_found" } as const;
    return { ok: true, jobIds: job ? [job] : [] } as const;
  });
}

/**
 * Before domains go (with their project or workspace, or removed): one `domain.remove` job
 * for those that reached Cloudflare or the host list. The rows are locked first, so a check
 * running now finishes before they are read. Null when none needs it.
 */
export async function queueDomainCleanup(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  where: SQL,
): Promise<string | null> {
  const rows = await tx
    .select({
      hostname: customDomain.hostname,
      providerId: customDomain.providerId,
      status: customDomain.status,
    })
    .from(customDomain)
    .where(and(eq(customDomain.workspaceId, workspaceId), where))
    .for("update");
  const domains = rows
    .filter((r) => r.providerId !== null || r.status === "connecting" || r.status === "active")
    .map((r) => ({ hostname: r.hostname, providerId: r.providerId }));
  if (domains.length === 0) return null;
  const payload: DomainRemovePayload = { domains };
  return (await insertOutbox(workspaceId, tx, key, "domain.remove", payload)).id;
}

/** A paused domain back to pending, when the plan has room again; then checked at once. */
export async function reconnectDomain(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
): Promise<{ ok: true; jobId: string } | { ok: false; error: DomainError; allowance?: number }> {
  return db.transaction(async (tx) => {
    await lockWorkspace(tx, workspaceId);
    const older = await projectAge(tx, workspaceId, projectId);
    const [row] = await tx
      .select({ id: customDomain.id })
      .from(customDomain)
      .where(
        and(
          eq(customDomain.workspaceId, workspaceId),
          eq(customDomain.projectId, projectId),
          eq(customDomain.status, "paused"),
        ),
      );
    if (older === null || !row) return { ok: false, error: "not_found" } as const;
    const limits = await domainLimits(tx, workspaceId);
    if (isLocked(older, limits.projects)) return { ok: false, error: "locked" } as const;
    if ((await connectedCount(tx, workspaceId)) >= limits.allowance) {
      return { ok: false, error: "limit", allowance: limits.allowance } as const;
    }
    await tx
      .update(customDomain)
      .set({ status: "pending", detail: null, checkedAt: null })
      .where(and(eq(customDomain.workspaceId, workspaceId), eq(customDomain.id, row.id)));
    const { id } = await insertOutbox(workspaceId, tx, key, "domain.check", { domainId: row.id });
    return { ok: true, jobId: id } as const;
  });
}

/**
 * Check now: queues a check unless one ran or was asked for in the last
 * CHECK_AGAIN_SECONDS (a press marks the domain checked, which only moves it back in the
 * regular sweep's queue). Paused domains use Reconnect instead.
 */
export async function requestDomainCheck(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  now: Date,
): Promise<{ ok: true; jobId: string } | { ok: false; error: "not_found" | "too_soon" }> {
  return db.transaction(async (tx) => {
    const since = new Date(now.getTime() - CHECK_AGAIN_SECONDS * 1000);
    const [row] = await tx
      .update(customDomain)
      .set({ checkedAt: now })
      .where(
        and(
          eq(customDomain.workspaceId, workspaceId),
          eq(customDomain.projectId, projectId),
          inArray(customDomain.status, ["pending", "connecting", "active"]),
          or(isNull(customDomain.checkedAt), lt(customDomain.checkedAt, since)),
        ),
      )
      .returning({ id: customDomain.id });
    if (!row) {
      const exists = await projectDomainId(tx, workspaceId, projectId);
      return { ok: false, error: exists ? "too_soon" : "not_found" } as const;
    }
    const { id } = await insertOutbox(workspaceId, tx, key, "domain.check", { domainId: row.id });
    return { ok: true, jobId: id } as const;
  });
}

/** The project's domain id; paused ones only with `includePaused`. */
async function projectDomainId(
  tx: Tx,
  workspaceId: string,
  projectId: string,
  includePaused = false,
) {
  const [row] = await tx
    .select({ id: customDomain.id })
    .from(customDomain)
    .where(
      and(
        eq(customDomain.workspaceId, workspaceId),
        eq(customDomain.projectId, projectId),
        includePaused ? undefined : ne(customDomain.status, "paused"),
      ),
    );
  return row?.id ?? null;
}

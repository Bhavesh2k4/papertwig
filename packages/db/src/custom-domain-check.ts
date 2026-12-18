import { isLocked } from "@papertwig/core";
import {
  claimExpired,
  domainFits,
  hasOwnershipValue,
  ownershipRecord,
} from "@papertwig/core/custom-domain";
import {
  type CustomHostname,
  deleteCustomHost,
  type HostnameApi,
  type HostStore,
  isLive,
  writeCustomHost,
} from "@papertwig/platform/custom-hostnames";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { domainLimits, isViolation, olderConnected } from "./custom-domain-rules.ts";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { project } from "./schema/project.ts";

// The custom domain check (Phase 6 slice 6), run only by the jobs Worker: for a `domain.check`
// job (added, Check now, Reconnect; followed every 5 minutes for an hour) and in each check
// run for domains not live yet (once a day for live ones). Job code: the workspace comes from the stored row. The row stays
// locked while Cloudflare is asked, so a removal waits and then sees what was made there.
//
//   pending      our TXT record found -> made at Cloudflare -> connecting
//   connecting   Cloudflare serves it with a certificate -> active (host list written)
//   any          past the plan or its project locked -> paused (off Cloudflare and the list)
//   never live   after CLAIM_DAYS -> deleted

export type DomainServices = {
  hostnames: HostnameApi;
  lookupTxt: (name: string) => Promise<string[] | null>;
  hosts: HostStore;
  now: Date;
};

export type DomainOutcome =
  | "gone"
  | "paused"
  | "expired"
  | "dns_failed"
  | "waiting_txt"
  | "taken"
  | "connecting"
  | "active";

/** Live domains are looked at again after this, for a downgrade or a removed CNAME. */
const LIVE_RECHECK_MS = 24 * 3600_000;

/** Ids of the domains due a regular check, those never or least recently checked first. */
export async function domainsToCheck(db: Db, now: Date, limit: number): Promise<string[]> {
  const stale = new Date(now.getTime() - LIVE_RECHECK_MS);
  const rows = await db
    .select({ id: customDomain.id })
    .from(customDomain)
    .where(
      or(
        inArray(customDomain.status, ["pending", "connecting"]),
        and(
          eq(customDomain.status, "active"),
          or(isNull(customDomain.checkedAt), lt(customDomain.checkedAt, stale)),
        ),
      ),
    )
    .orderBy(sql`${customDomain.checkedAt} asc nulls first`, asc(customDomain.id))
    .limit(limit);
  return rows.map((r) => r.id);
}

/**
 * Checks one domain (above). With `workspaceId` (a job's outbox row), a domain of another
 * workspace reads as gone. In a transaction already (an outbox job), it runs in a savepoint.
 */
export async function checkDomain(
  db: Db | Tx,
  services: DomainServices,
  domainId: string,
  workspaceId?: string,
): Promise<DomainOutcome> {
  try {
    return await db.transaction((tx) => check(tx, services, domainId, workspaceId));
  } catch (err) {
    // Another workspace proved the same name at the same moment: it keeps it.
    if (isViolation(err, "custom_domain_hostname_proven_idx")) {
      await db
        .update(customDomain)
        .set({ detail: "taken", checkedAt: services.now })
        .where(eq(customDomain.id, domainId));
      return "taken";
    }
    throw err;
  }
}

async function check(
  tx: Tx,
  s: DomainServices,
  domainId: string,
  workspaceId: string | undefined,
): Promise<DomainOutcome> {
  const [row] = await tx
    .select({
      id: customDomain.id,
      workspaceId: customDomain.workspaceId,
      hostname: customDomain.hostname,
      token: customDomain.token,
      status: customDomain.status,
      providerId: customDomain.providerId,
      connectedAt: customDomain.connectedAt,
      createdAt: customDomain.createdAt,
      slug: project.slug,
      olderProjects,
    })
    .from(customDomain)
    .innerJoin(
      project,
      and(
        eq(project.workspaceId, customDomain.workspaceId),
        eq(project.id, customDomain.projectId),
      ),
    )
    .where(eq(customDomain.id, domainId))
    .for("update", { of: customDomain });
  if (!row || (workspaceId !== undefined && row.workspaceId !== workspaceId)) return "gone";
  if (row.status === "paused") return "paused";
  const save = (values: Partial<typeof customDomain.$inferInsert>) =>
    tx
      .update(customDomain)
      .set({ checkedAt: s.now, ...values })
      .where(eq(customDomain.id, row.id));

  const limits = await domainLimits(tx, row.workspaceId);
  const fits = domainFits({
    projectLocked: isLocked(row.olderProjects, limits.projects),
    olderConnected: await olderConnected(tx, row.workspaceId, row),
    allowance: limits.allowance,
  });
  const expired = row.connectedAt === null && claimExpired(row.createdAt, s.now);
  if (!fits || expired) {
    if (row.providerId) await s.hostnames.remove(row.providerId);
    await deleteCustomHost(s.hosts, row.hostname);
    if (expired) {
      await tx.delete(customDomain).where(eq(customDomain.id, row.id));
      return "expired";
    }
    await save({ status: "paused", providerId: null, detail: null });
    return "paused";
  }

  let found: CustomHostname | null = null;
  if (row.status === "pending" || !row.providerId) {
    const answers = await s.lookupTxt(ownershipRecord(row.hostname, row.token).name);
    if (answers === null) {
      await save({ detail: "dns_failed" });
      return "dns_failed";
    }
    if (!hasOwnershipValue(answers, row.token)) {
      await save({ status: "pending", providerId: null, detail: null });
      return "waiting_txt";
    }
    if (await provenByAnother(tx, row.hostname, row.id)) {
      await save({ detail: "taken" });
      return "taken";
    }
    // Found first, in case an earlier run made it and stopped before saving.
    found = (await s.hostnames.find(row.hostname)) ?? (await s.hostnames.create(row.hostname));
  } else {
    found = await s.hostnames.get(row.providerId);
    if (!found) {
      // Gone from Cloudflare (removed by hand): start again from the TXT record.
      await save({ status: "pending", providerId: null, detail: null });
      return "waiting_txt";
    }
  }
  // Cloudflare tries the certificate again only when asked, once the CNAME is in place.
  if (!isLive(found) && found.sslStatus === "pending_validation") {
    found = (await s.hostnames.retry(found.id)) ?? found;
  }
  if (isLive(found)) {
    await writeCustomHost(s.hosts, row.hostname, row.slug);
    await save({
      status: "active",
      providerId: found.id,
      detail: null,
      connectedAt: row.connectedAt ?? s.now,
    });
    return "active";
  }
  await save({ status: "connecting", providerId: found.id, detail: describe(found) });
  return "connecting";
}

async function provenByAnother(tx: Tx, hostname: string, id: string): Promise<boolean> {
  const [other] = await tx
    .select({ id: customDomain.id })
    .from(customDomain)
    .where(
      and(
        eq(customDomain.hostname, hostname),
        sql`${customDomain.status} <> 'pending'`,
        sql`${customDomain.id} <> ${id}`,
      ),
    )
    .limit(1);
  return other !== undefined;
}

/** Cloudflare's state in a few words, for the dashboard (at most 200 characters). */
function describe(h: CustomHostname): string {
  const text = h.errors[0] ?? `hostname ${h.status}, certificate ${h.sslStatus ?? "not started"}`;
  return text.slice(0, 200);
}

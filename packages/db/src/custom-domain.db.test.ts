import { DomainRemovePayload, importSealKey, unseal } from "@papertwig/core";
import type { CustomHostname, HostnameApi } from "@papertwig/platform/custom-hostnames";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addDomain,
  listDomains,
  projectDomain,
  reconnectDomain,
  removeDomain,
  requestDomainCheck,
} from "./custom-domain.ts";
import { checkDomain, type DomainServices, domainsToCheck } from "./custom-domain-check.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Phase 6 slice 6: custom domains. Cloudflare, DNS and KV are fakes; the database is real.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;

type Person = { userId: string; ws: WorkspaceId };

async function person(plan?: "starter" | "pro"): Promise<Person> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  if (plan) await setPlan(userId, plan);
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function setPlan(userId: string, planKey: "free" | "starter" | "pro", extraDomains = 0) {
  await db.delete(subscription).where(eq(subscription.userId, userId));
  if (planKey === "free") return;
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey,
    status: "active",
    interval: "monthly",
    currentPeriodEnd: new Date(Date.now() + 20 * 24 * 3600_000),
    extraDomains,
  });
}

async function newProject(ws: WorkspaceId) {
  const r = await createProject(ws, db, "pro", { name: "Site", slug: `d-${uuidv7().slice(-12)}` });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

const host = () => `forms.${uuidv7().slice(-12)}.example.com`;

// Cloudflare's custom hostnames, the public DNS and the pages Worker's host list.
const cloudflare = new Map<string, CustomHostname>();
const dns = new Map<string, string[]>();
const hosts = new Map<string, string>();
let live = false;

const hostnames: HostnameApi = {
  find: async (h) => [...cloudflare.values()].find((x) => x.hostname === h) ?? null,
  get: async (id) => {
    const h = cloudflare.get(id);
    return h
      ? {
          ...h,
          status: live ? "active" : "pending",
          sslStatus: live ? "active" : "pending_validation",
        }
      : null;
  },
  create: async (hostname) => {
    const h = {
      id: `ch_${uuidv7()}`,
      hostname,
      status: "pending",
      sslStatus: "initializing",
      errors: [],
    };
    cloudflare.set(h.id, h);
    return h;
  },
  retry: async (id) => hostnames.get(id),
  remove: async (id) => void cloudflare.delete(id),
};

const services = (now = new Date()): DomainServices => ({
  hostnames,
  lookupTxt: async (name) => dns.get(name) ?? [],
  hosts: {
    get: async (k) => hosts.get(k) ?? null,
    put: async (k, v) => void hosts.set(k, v),
    delete: async (k) => void hosts.delete(k),
  },
  now,
});

/** Puts the claim's TXT record in DNS. */
async function prove(projectWs: WorkspaceId, projectId: string) {
  const d = await projectDomain(projectWs, db, projectId);
  if (!d) throw new Error("no domain");
  dns.set(`_papertwig.${d.hostname}`, [`papertwig-verify=${d.token}`]);
  return d;
}

/** Proves the claim and lets Cloudflare finish: made there on one check, live on the next. */
async function connect(ws: WorkspaceId, projectId: string, id: string) {
  await prove(ws, projectId);
  live = true;
  expect(await checkDomain(db, services(), id)).toBe("connecting");
  expect(await checkDomain(db, services(), id)).toBe("active");
}

async function jobs(ws: string, topic: "domain.check" | "domain.remove") {
  return db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, topic)));
}

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  client = new Client({ connectionString: made.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

beforeEach(() => {
  live = false;
});

describe("adding a domain", () => {
  it("needs a plan with domains", async () => {
    const a = await person();
    const p = await newProject(a.ws);
    expect(await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() })).toEqual({
      ok: false,
      error: "limit",
      allowance: 0,
    });
  });

  it("claims the name, queues a check, and keeps to one per project and the plan's number", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    expect(r.ok && r.domain.status).toBe("pending");
    expect(r.ok && r.domain.token).toMatch(/^[0-9a-f]{32}$/);
    expect(await jobs(a.ws, "domain.check")).toHaveLength(1);
    expect(await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() })).toEqual({
      ok: false,
      error: "has_domain",
    });
    const q = await newProject(a.ws);
    expect(await addDomain(a.ws, db, key, { projectId: q.id, hostname: host() })).toEqual({
      ok: false,
      error: "limit",
      allowance: 1,
    });
  });

  it("counts Pro's extra domains, and none on a plan that doesn't sell them", async () => {
    const a = await person();
    await setPlan(a.userId, "pro", 1);
    const added: string[] = [];
    for (let i = 0; i < 7; i++) {
      const p = await newProject(a.ws);
      const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
      if (r.ok) added.push(r.domain.id);
      else expect(r).toEqual({ ok: false, error: "limit", allowance: 6 });
    }
    expect(added).toHaveLength(6);
    // The extra dropped at the renewal: the newest pauses at its next check.
    await setPlan(a.userId, "pro", 0);
    expect(await checkDomain(db, services(), added[5] ?? "")).toBe("paused");
    expect(await checkDomain(db, services(), added[4] ?? "")).toBe("waiting_txt");

    const b = await person();
    await setPlan(b.userId, "starter", 2);
    const p = await newProject(b.ws);
    expect((await addDomain(b.ws, db, key, { projectId: p.id, hostname: host() })).ok).toBe(true);
    const q = await newProject(b.ws);
    expect(await addDomain(b.ws, db, key, { projectId: q.id, hostname: host() })).toEqual({
      ok: false,
      error: "limit",
      allowance: 1,
    });
  });

  it("refuses a locked project", async () => {
    const a = await person("starter");
    for (let i = 0; i < 3; i++) await newProject(a.ws);
    const fourth = await newProject(a.ws);
    expect(await addDomain(a.ws, db, key, { projectId: fourth.id, hostname: host() })).toEqual({
      ok: false,
      error: "locked",
    });
  });
});

describe("tenant isolation", () => {
  it("workspace B can neither read nor change A's domain", async () => {
    const a = await person("starter");
    const b = await person("pro");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    if (!r.ok) throw new Error(r.error);
    expect(await projectDomain(b.ws, db, p.id)).toBeNull();
    expect(await listDomains(b.ws, db)).toEqual([]);
    expect(await removeDomain(b.ws, db, key, p.id)).toEqual({ ok: false, error: "not_found" });
    expect(await reconnectDomain(b.ws, db, key, p.id)).toEqual({ ok: false, error: "not_found" });
    expect(await requestDomainCheck(b.ws, db, key, p.id, new Date())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await addDomain(b.ws, db, key, { projectId: p.id, hostname: host() })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await projectDomain(a.ws, db, p.id)).toMatchObject({ id: r.domain.id });
  });
});

describe("the check", () => {
  it("waits for the TXT record, then Cloudflare, then lists the host", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    if (!r.ok) throw new Error(r.error);
    expect(await checkDomain(db, services(), r.domain.id)).toBe("waiting_txt");
    expect(
      cloudflare.size === 0 ||
        ![...cloudflare.values()].some((h) => h.hostname === r.domain.hostname),
    ).toBe(true);

    await prove(a.ws, p.id);
    expect(await checkDomain(db, services(), r.domain.id)).toBe("connecting");
    const connecting = await projectDomain(a.ws, db, p.id);
    expect(connecting).toMatchObject({ status: "connecting", connectedAt: null });
    expect(connecting?.detail).toContain("pending");
    expect(hosts.has(`custom-host/${r.domain.hostname}`)).toBe(false);

    live = true;
    expect(await checkDomain(db, services(), r.domain.id)).toBe("active");
    expect(hosts.get(`custom-host/${r.domain.hostname}`)).toBe(p.slug);
    const active = await projectDomain(a.ws, db, p.id);
    expect(active?.status).toBe("active");
    expect(active?.connectedAt).toBeInstanceOf(Date);
  });

  it("lets the first to prove a name keep it", async () => {
    const name = host();
    const a = await person("starter");
    const b = await person("starter");
    const pa = await newProject(a.ws);
    const pb = await newProject(b.ws);
    const ra = await addDomain(a.ws, db, key, { projectId: pa.id, hostname: name });
    const rb = await addDomain(b.ws, db, key, { projectId: pb.id, hostname: name });
    if (!ra.ok || !rb.ok) throw new Error("claims");
    await prove(a.ws, pa.id);
    expect(await checkDomain(db, services(), ra.domain.id)).toBe("connecting");
    // B's own record is there too, but the name is A's now.
    await prove(b.ws, pb.id);
    expect(await checkDomain(db, services(), rb.domain.id)).toBe("taken");
    expect((await projectDomain(b.ws, db, pb.id))?.status).toBe("pending");
    const c = await person("starter");
    const pc = await newProject(c.ws);
    expect(await addDomain(c.ws, db, key, { projectId: pc.id, hostname: name })).toEqual({
      ok: false,
      error: "taken",
    });
  });

  it("pauses a domain past the plan, deleting nothing, and Reconnect brings it back", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    if (!r.ok) throw new Error(r.error);
    await connect(a.ws, p.id, r.domain.id);

    await setPlan(a.userId, "free");
    expect(await checkDomain(db, services(), r.domain.id)).toBe("paused");
    const paused = await projectDomain(a.ws, db, p.id);
    expect(paused).toMatchObject({ status: "paused", hostname: r.domain.hostname });
    expect(hosts.has(`custom-host/${r.domain.hostname}`)).toBe(false);
    expect([...cloudflare.values()].some((h) => h.hostname === r.domain.hostname)).toBe(false);
    expect(await checkDomain(db, services(), r.domain.id)).toBe("paused");

    expect(await reconnectDomain(a.ws, db, key, p.id)).toEqual({
      ok: false,
      error: "limit",
      allowance: 0,
    });
    await setPlan(a.userId, "starter");
    const back = await reconnectDomain(a.ws, db, key, p.id);
    expect(back.ok).toBe(true);
    expect(await checkDomain(db, services(), r.domain.id)).toBe("connecting");
    expect(await checkDomain(db, services(), r.domain.id)).toBe("active");
  });

  it("keeps the oldest domains after a downgrade", async () => {
    const a = await person("pro");
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const p = await newProject(a.ws);
      const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
      if (!r.ok) throw new Error(r.error);
      ids.push(r.domain.id);
    }
    await setPlan(a.userId, "starter");
    // Newest first, to show the order of checks does not matter.
    expect(await checkDomain(db, services(), ids[1] ?? "")).toBe("paused");
    expect(await checkDomain(db, services(), ids[0] ?? "")).toBe("waiting_txt");
  });

  it("removes a claim never connected after three days", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    if (!r.ok) throw new Error(r.error);
    const later = new Date(Date.now() + 3 * 24 * 3600_000 + 60_000);
    expect(await checkDomain(db, services(later), r.domain.id)).toBe("expired");
    expect(await projectDomain(a.ws, db, p.id)).toBeNull();
    expect(await checkDomain(db, services(later), r.domain.id)).toBe("gone");
  });

  it("starts again from the TXT record when Cloudflare lost the hostname", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    const r = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    if (!r.ok) throw new Error(r.error);
    await prove(a.ws, p.id);
    await checkDomain(db, services(), r.domain.id);
    for (const [id, h] of cloudflare) if (h.hostname === r.domain.hostname) cloudflare.delete(id);
    expect(await checkDomain(db, services(), r.domain.id)).toBe("waiting_txt");
    expect(await checkDomain(db, services(), r.domain.id)).toBe("connecting");
  });
});

describe("removing", () => {
  it("queues Cloudflare's cleanup only for a domain that got there", async () => {
    const a = await person("pro");
    const p = await newProject(a.ws);
    const q = await newProject(a.ws);
    const pending = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    const made = await addDomain(a.ws, db, key, { projectId: q.id, hostname: host() });
    if (!pending.ok || !made.ok) throw new Error("add");
    await prove(a.ws, q.id);
    await checkDomain(db, services(), made.domain.id);

    expect(await removeDomain(a.ws, db, key, p.id)).toEqual({ ok: true, jobIds: [] });
    const removed = await removeDomain(a.ws, db, key, q.id);
    expect(removed.ok && removed.jobIds).toHaveLength(1);
    const [job] = await jobs(a.ws, "domain.remove");
    if (!job) throw new Error("no job");
    const payload = DomainRemovePayload.parse(await unseal(key, job.id, job.payload));
    expect(payload.domains).toEqual([
      { hostname: made.domain.hostname, providerId: expect.stringMatching(/^ch_/) },
    ]);
    expect(await listDomains(a.ws, db)).toEqual([]);
  });

  it("queues the cleanup when the project or the workspace goes", async () => {
    const a = await person("pro");
    const p = await newProject(a.ws);
    const q = await newProject(a.ws);
    for (const proj of [p, q]) {
      const r = await addDomain(a.ws, db, key, { projectId: proj.id, hostname: host() });
      if (!r.ok) throw new Error(r.error);
      await prove(a.ws, proj.id);
      await checkDomain(db, services(), r.domain.id);
    }
    const del = await deleteProject(a.ws, db, key, p.id);
    expect(del.ok).toBe(true);
    expect(await jobs(a.ws, "domain.remove")).toHaveLength(1);
    const gone = await deleteWorkspace(a.ws, db, key);
    expect(gone.ok).toBe(true);
    const rows = await db
      .select()
      .from(outbox)
      .where(
        and(
          eq(outbox.topic, "domain.remove"),
          gone.ok ? inArray(outbox.id, gone.jobIds) : undefined,
        ),
      );
    expect(rows).toHaveLength(1);
  });
});

describe("Check now and the regular check", () => {
  it("asks at most once every 30 seconds", async () => {
    const a = await person("starter");
    const p = await newProject(a.ws);
    await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    const now = new Date();
    expect((await requestDomainCheck(a.ws, db, key, p.id, now)).ok).toBe(true);
    expect(await requestDomainCheck(a.ws, db, key, p.id, new Date(now.getTime() + 10_000))).toEqual(
      {
        ok: false,
        error: "too_soon",
      },
    );
    expect(
      (await requestDomainCheck(a.ws, db, key, p.id, new Date(now.getTime() + 31_000))).ok,
    ).toBe(true);
  });

  it("picks domains not live yet, and live ones once a day", async () => {
    const a = await person("pro");
    const p = await newProject(a.ws);
    const q = await newProject(a.ws);
    const waiting = await addDomain(a.ws, db, key, { projectId: p.id, hostname: host() });
    const done = await addDomain(a.ws, db, key, { projectId: q.id, hostname: host() });
    if (!waiting.ok || !done.ok) throw new Error("add");
    await connect(a.ws, q.id, done.domain.id);
    const due = await domainsToCheck(db, new Date(), 1000);
    expect(due).toContain(waiting.domain.id);
    expect(due).not.toContain(done.domain.id);
    const tomorrow = new Date(Date.now() + 25 * 3600_000);
    expect(await domainsToCheck(db, tomorrow, 1000)).toContain(done.domain.id);
    const [row] = await db.select().from(customDomain).where(eq(customDomain.id, done.domain.id));
    expect(row?.status).toBe("active");
  });
});

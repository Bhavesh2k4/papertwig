// Usage: node --env-file=.env db/host-checks.ts
// Slice 6 checks: host classification, the route gate, project lookup by subdomain and
// tenant isolation of public snapshots. Needs DATABASE_URL (local Docker).
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { classifyHost, type HostConfig, pagesHost, routeAllowed } from "../lib/host.ts";
import { readProjectSnapshot, type Snapshot, type SnapshotKv, writeSnapshot } from "../lib/snapshot.ts";
import { insertProject, resolveProjectBySlug } from "./projects.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}

// ---- Host classification ----
const cfg: HostConfig = { appHost: "app.papertwig.test", pagesDomain: "papertwig.link" };
const kind = (h: string | null | undefined) => classifyHost(h, cfg);
const slugOf = (h: string | null | undefined) => {
  const k = kind(h);
  return k.kind === "pages" ? k.projectSlug : null;
};

check("host: app host is app", kind("app.papertwig.test").kind === "app");
check("host: app host with port is app", kind("app.papertwig.test:4180").kind === "app");
check("host: app host lookalike is unknown", kind("app.papertwig.test.evil.com").kind === "unknown" && kind("x.app.papertwig.test").kind === "unknown");
check("host: subdomain is pages",slugOf("acme.papertwig.link") === "acme");
check("host: pages result carries normalised host", (() => { const k = kind("ACME.papertwig.link."); return k.kind === "pages" && k.host === "acme.papertwig.link"; })());
check("host: uppercase is lowercased", slugOf("ACME.PaperTwig.LINK") === "acme");
check("host: port stripped", slugOf("acme.papertwig.link:4180") === "acme");
check("host: trailing dot stripped", slugOf("acme.papertwig.link.") === "acme");
check("host: digits and hyphens allowed", slugOf("acme-2.papertwig.link") === "acme-2");
check("host: bare pages domain is unknown", kind("papertwig.link").kind === "unknown");
check("host: nested subdomain is unknown", kind("a.b.papertwig.link").kind === "unknown");
check("host: lookalike suffix is unknown", kind("acme.papertwig.link.evil.com").kind === "unknown");
check("host: lookalike prefix is unknown", kind("acme.evilpapertwig.link").kind === "unknown");
check("host: other domain is unknown", kind("example.com").kind === "unknown");
check("host: missing host is unknown", kind(null).kind === "unknown" && kind(undefined).kind === "unknown");
check("host: empty host is unknown", kind("").kind === "unknown");
check("host: IPv4 is unknown", kind("203.0.113.9").kind === "unknown");
check("host: IPv6 is unknown", kind("[::1]:4180").kind === "unknown");
check("host: underscore label is unknown", kind("ac_me.papertwig.link").kind === "unknown");
check("host: leading hyphen is unknown", kind("-acme.papertwig.link").kind === "unknown");
check("host: empty label is unknown", kind(".papertwig.link").kind === "unknown");
check("host: 64-char label is unknown", kind(`${"a".repeat(64)}.papertwig.link`).kind === "unknown");
check("host: 254-char host is unknown", kind(`${"a.".repeat(120)}papertwig.link`).kind === "unknown");
check("host: punycode label is unknown", kind("xn--80ak6aa92e.papertwig.link").kind === "unknown");
check("host: non-ASCII is unknown", kind("äcme.papertwig.link").kind === "unknown");
check("host: whitespace is unknown", kind(" acme.papertwig.link").kind === "unknown");
check("host: userinfo is unknown", kind("user@acme.papertwig.link").kind === "unknown");
check("host: bad port is unknown", kind("acme.papertwig.link:abc").kind === "unknown");
for (const r of ["www", "app", "api", "admin", "mail", "docs", "blog", "status"]) {
  check(`host: reserved '${r}' is unknown`, kind(`${r}.papertwig.link`).kind === "unknown");
}
check("host: pagesHost round-trips", slugOf(pagesHost("acme", cfg.pagesDomain)) === "acme");

// ---- Route gate ----
const app = { kind: "app" } as const;
const pages = { kind: "pages", projectSlug: "acme", host: "acme.papertwig.link" } as const;
const unknown = { kind: "unknown" } as const;
check("gate: app serves dashboard", routeAllowed(app, "/dashboard"));
check("gate: app serves auth API", routeAllowed(app, "/api/auth/sign-in/magic-link"));
check("gate: app serves home", routeAllowed(app, "/"));
check("gate: app blocks public pages", !routeAllowed(app, "/p/launch"));
check("gate: app blocks /p", !routeAllowed(app, "/p"));
check("gate: pages serves public page", routeAllowed(pages, "/p/launch"));
check("gate: pages blocks /p alone", !routeAllowed(pages, "/p") && !routeAllowed(pages, "/p/"));
check("gate: pages blocks home", !routeAllowed(pages, "/"));
check("gate: pages blocks dashboard", !routeAllowed(pages, "/dashboard"));
check("gate: pages blocks auth API", !routeAllowed(pages, "/api/auth/sign-in/magic-link"));
check("gate: pages blocks publish API", !routeAllowed(pages, "/api/publish"));
check("gate: pages blocks sign-in", !routeAllowed(pages, "/sign-in"));
check("gate: pages blocks /pa lookalike", !routeAllowed(pages, "/pancake"));
check("gate: unknown blocks everything", !routeAllowed(unknown, "/") && !routeAllowed(unknown, "/p/launch") && !routeAllowed(unknown, "/dashboard"));

// ---- Project lookup and tenant isolation ----
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new Client({ connectionString: url });
await client.connect();
try {
  const db = drizzle(client);
  const workspaceA = uuidv7();
  const workspaceB = uuidv7();
  const suffix = uuidv7().slice(-8);
  const slugA = `a-${suffix}`;
  const slugB = `b-${suffix}`;

  const a = await insertProject(workspaceA, db, slugA);
  const b = await insertProject(workspaceB, db, slugB);
  check("project: A's write lands in A", a.workspaceId === workspaceA && a.slug === slugA);
  check("project: subdomain resolves to A", (await resolveProjectBySlug(db, slugA))?.workspaceId === workspaceA);
  check("project: subdomain resolves to B", (await resolveProjectBySlug(db, slugB))?.workspaceId === workspaceB);
  check("project: unknown subdomain is null", (await resolveProjectBySlug(db, `zz-${suffix}`)) === null);
  check("project: invalid slug is null without a query", (await resolveProjectBySlug(db, "a' or '1'='1")) === null);
  let duplicateRejected = false;
  try {
    await insertProject(workspaceB, db, slugA);
  } catch {
    duplicateRejected = true;
  }
  check("project: B cannot take A's subdomain", duplicateRejected);
  check("project: A still owns its subdomain", (await resolveProjectBySlug(db, slugA))?.workspaceId === workspaceA);

  // Snapshots: in-memory KV, written through the same function the jobs Worker uses.
  const store = new Map<string, string>();
  const kv: SnapshotKv = {
    get: (async (key: string) => store.get(key) ?? null) as SnapshotKv["get"],
    put: (async (key: string, value: string) => void store.set(key, value)) as SnapshotKv["put"],
  };
  const snap = (workspaceId: string, projectSlug: string, slug: string, title: string): Snapshot => ({
    v: 1, workspaceId, host: pagesHost(projectSlug, cfg.pagesDomain), slug, title, version: 1, publishedAt: new Date().toISOString(),
  });
  await writeSnapshot(kv, workspaceA, snap(workspaceA, slugA, "launch", "A launch"));
  await writeSnapshot(kv, workspaceB, snap(workspaceB, slugB, "launch", "B launch"));

  check("snapshot: A's host serves A's page", (await readProjectSnapshot(kv, a, cfg.pagesDomain, "launch"))?.title === "A launch");
  check("snapshot: B's host serves B's page", (await readProjectSnapshot(kv, b, cfg.pagesDomain, "launch"))?.title === "B launch");
  check("snapshot: unknown page on A's host is null", (await readProjectSnapshot(kv, a, cfg.pagesDomain, "other")) === null);

  // A value under A's host that claims B's workspace (bug or tampering) is never served.
  store.set(`snap:v1:${pagesHost(slugA, cfg.pagesDomain)}:mixed`, JSON.stringify(snap(workspaceB, slugA, "mixed", "B on A")));
  check("snapshot: other workspace's data on A's host is null", (await readProjectSnapshot(kv, a, cfg.pagesDomain, "mixed")) === null);
  // B's page exists, but only under B's host.
  await writeSnapshot(kv, workspaceB, snap(workspaceB, slugB, "only-b", "B only"));
  check("snapshot: B's page is not served on A's host", (await readProjectSnapshot(kv, a, cfg.pagesDomain, "only-b")) === null);
} finally {
  await client.end();
}

process.exit(failed ? 1 : 0);

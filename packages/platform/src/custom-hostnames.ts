import { z } from "zod";

// Custom domains' outside services (Phase 6 slice 6; core custom-domain.ts): Cloudflare for
// SaaS custom hostnames on the pages zone, a DNS lookup for the ownership TXT record, and
// the pages Worker's host list in Workers KV. Plain fetch, no SDK. Only the jobs Worker
// holds the token (CLOUDFLARE_HOSTNAMES_TOKEN, "SSL and Certificates Write" on the zone).
// Docs: https://developers.cloudflare.com/api/resources/custom_hostnames/

const API = "https://api.cloudflare.com/client/v4";
const DOH = "https://cloudflare-dns.com/dns-query";
const TIMEOUT_MS = 10_000;

export type CustomHostname = {
  id: string;
  hostname: string;
  /** Cloudflare's hostname status ("active", "pending", "moved", ...). */
  status: string;
  /** The certificate's status ("active", "pending_validation", ...); null before one. */
  sslStatus: string | null;
  /** Cloudflare's own words on what is wrong, if anything. */
  errors: string[];
};

export type HostnameApi = {
  /** The custom hostname with this name, or null. */
  find(hostname: string): Promise<CustomHostname | null>;
  /** Null when Cloudflare has none with this id. */
  get(id: string): Promise<CustomHostname | null>;
  create(hostname: string): Promise<CustomHostname>;
  /** Asks Cloudflare to try the certificate again (needed once the CNAME is in place). */
  retry(id: string): Promise<CustomHostname | null>;
  /** Removing one that is already gone succeeds. */
  remove(id: string): Promise<void>;
};

const Hostname = z.object({
  id: z.string().min(1),
  hostname: z.string(),
  status: z.string(),
  ssl: z
    .object({
      status: z.string().optional(),
      validation_errors: z.array(z.object({ message: z.string() })).optional(),
    })
    .nullish(),
  verification_errors: z.array(z.string()).nullish(),
});

const Envelope = z.object({
  success: z.boolean(),
  errors: z.array(z.object({ code: z.number(), message: z.string() })).default([]),
  result: z.unknown(),
});

/** A failed Cloudflare call: the HTTP status and Cloudflare's error codes, never the token. */
export class CloudflareError extends Error {
  constructor(
    readonly status: number,
    readonly codes: number[],
  ) {
    super(`cloudflare_${status}${codes.length ? `_${codes.join("_")}` : ""}`);
    this.name = "CloudflareError";
  }
}

// Cloudflare's own SSL settings for a customer hostname: HTTP validation (the CNAME is the
// proof), a DV certificate, TLS 1.2 and up.
const SSL = { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } as const;

function toHostname(raw: unknown): CustomHostname {
  const h = Hostname.parse(raw);
  return {
    id: h.id,
    hostname: h.hostname,
    status: h.status,
    sslStatus: h.ssl?.status ?? null,
    errors: [
      ...(h.verification_errors ?? []),
      ...(h.ssl?.validation_errors ?? []).map((e) => e.message),
    ],
  };
}

export function cloudflareHostnames(config: {
  token: string;
  zoneId: string;
  fetchFn?: typeof fetch;
}): HostnameApi {
  const base = `${API}/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames`;
  const call = async (path: string, init: { method: string; body?: unknown }) => {
    const res = await (config.fetchFn ?? fetch)(`${base}${path}`, {
      method: init.method,
      headers: {
        authorization: `Bearer ${config.token}`,
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const parsed = Envelope.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new CloudflareError(res.status, []);
    if (!res.ok || !parsed.data.success) {
      throw new CloudflareError(
        res.status,
        parsed.data.errors.map((e) => e.code),
      );
    }
    return { status: res.status, result: parsed.data.result };
  };
  const orNull = async <T>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof CloudflareError && err.status === 404) return null;
      throw err;
    }
  };

  return {
    async find(hostname) {
      const { result } = await call(`?hostname=${encodeURIComponent(hostname)}`, {
        method: "GET",
      });
      const list = z.array(z.unknown()).parse(result);
      const found = list.map(toHostname).find((h) => h.hostname === hostname);
      return found ?? null;
    },
    get: (id) =>
      orNull(async () =>
        toHostname((await call(`/${encodeURIComponent(id)}`, { method: "GET" })).result),
      ),
    async create(hostname) {
      const { result } = await call("", { method: "POST", body: { hostname, ssl: SSL } });
      return toHostname(result);
    },
    retry: (id) =>
      orNull(async () =>
        toHostname(
          (await call(`/${encodeURIComponent(id)}`, { method: "PATCH", body: { ssl: SSL } }))
            .result,
        ),
      ),
    async remove(id) {
      await orNull(() => call(`/${encodeURIComponent(id)}`, { method: "DELETE" }));
    },
  };
}

/** True when Cloudflare serves the hostname with its certificate. */
export function isLive(h: CustomHostname): boolean {
  return h.status === "active" && h.sslStatus === "active";
}

const DnsAnswer = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/**
 * The TXT strings at `name`, through Cloudflare's public DNS over HTTPS; empty when there
 * are none, null when the lookup itself failed (try again later).
 */
export async function lookupTxt(
  name: string,
  fetchFn: typeof fetch = fetch,
): Promise<string[] | null> {
  try {
    const res = await fetchFn(`${DOH}?name=${encodeURIComponent(name)}&type=TXT`, {
      headers: { accept: "application/dns-json" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const body = DnsAnswer.safeParse(await res.json());
    if (!body.success) return null;
    // 0 is an answer, 3 (NXDOMAIN) means no such name; anything else is a failure.
    if (body.data.Status === 3) return [];
    if (body.data.Status !== 0) return null;
    // TXT data comes quoted, long values as several quoted strings: join them.
    return (body.data.Answer ?? [])
      .filter((a) => a.type === 16)
      .map((a) => a.data.replace(/^"|"$/g, "").replace(/"\s*"/g, ""));
  } catch {
    return null;
  }
}

// The pages Worker's list of live custom hosts, in the SNAPSHOTS KV namespace under their
// own prefix (written only by the jobs Worker once a domain is proven and live). A host
// that is not listed is not served. KV may take up to a minute to show a change.

/** The parts of a KV namespace binding used here, so this file needs no Workers types. */
export type HostStore = {
  get(key: string, options: { type: "text"; cacheTtl?: number }): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
};

const hostKey = (hostname: string) => `custom-host/${hostname}`;

/** The project slug served on this custom host, or null. */
export async function readCustomHost(kv: HostStore, hostname: string): Promise<string | null> {
  return kv.get(hostKey(hostname), { type: "text", cacheTtl: 60 });
}

export async function writeCustomHost(
  kv: HostStore,
  hostname: string,
  slug: string,
): Promise<void> {
  await kv.put(hostKey(hostname), slug);
}

export async function deleteCustomHost(kv: HostStore, hostname: string): Promise<void> {
  await kv.delete(hostKey(hostname));
}

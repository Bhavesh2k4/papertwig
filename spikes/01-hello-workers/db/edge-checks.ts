// Usage: node db/edge-checks.ts
// Slice 5 checks with a fake fetch and an in-memory KV: Turnstile verification, KV
// snapshot keys and writes, Analytics Engine data points. No database or network.
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { PermanentError } from "./outbox.ts";
import { readSnapshot, type Snapshot, type SnapshotKv, snapshotKey, writeSnapshot } from "../lib/snapshot.ts";
import { SITEVERIFY_URL, type TurnstileCheck, verifyTurnstile } from "../lib/turnstile.ts";
import { recordView, viewDataPoint } from "../lib/views.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
async function rejectsWith(p: Promise<unknown>, code: string): Promise<boolean> {
  try {
    await p;
    return false;
  } catch (err) {
    return err instanceof PermanentError && err.code === code;
  }
}

// ---- Turnstile ----
const SECRET = "test-secret-value";
const TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
let calls = 0;
let lastBody = "";
function replyWith(status: number, body: unknown): typeof fetch {
  return async (url, init) => {
    calls++;
    lastBody = String(init?.body ?? "");
    if (String(url) !== SITEVERIFY_URL) throw new Error("wrong url");
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}
const pass = replyWith(200, { success: true, hostname: "example.com", action: "submit", "error-codes": [] });
const base: TurnstileCheck = { secret: SECRET, token: TOKEN, remoteIp: "203.0.113.9", expectedHostname: "example.com", fetchFn: pass };
async function reason(c: Partial<TurnstileCheck>): Promise<string> {
  const r = await verifyTurnstile({ ...base, ...c });
  return r.ok ? "ok" : r.reason;
}

check("turnstile: success passes", (await reason({})) === "ok");
check("turnstile: sends secret, token and remoteip", JSON.parse(lastBody).secret === SECRET && JSON.parse(lastBody).response === TOKEN && JSON.parse(lastBody).remoteip === "203.0.113.9");
check("turnstile: omits remoteip when unknown", (await reason({ remoteIp: null })) === "ok" && !("remoteip" in JSON.parse(lastBody)));
calls = 0;
check("turnstile: missing token rejected", (await reason({ token: null })) === "missing_token");
check("turnstile: empty token rejected", (await reason({ token: "" })) === "missing_token");
check("turnstile: 2049-char token rejected", (await reason({ token: "a".repeat(2049) })) === "missing_token");
check("turnstile: non-string token rejected", (await reason({ token: new File(["x"], "x") })) === "missing_token");
check("turnstile: bad tokens make no network call", calls === 0);
check("turnstile: missing secret fails closed", (await reason({ secret: undefined })) === "unavailable");
check("turnstile: explicit failure rejected", (await reason({ fetchFn: replyWith(200, { success: false, "error-codes": ["invalid-input-response"] }) })) === "rejected");
const dup = await verifyTurnstile({ ...base, fetchFn: replyWith(200, { success: false, "error-codes": ["timeout-or-duplicate"] }) });
check("turnstile: spent token rejected with its code", !dup.ok && dup.reason === "rejected" && dup.codes[0] === "timeout-or-duplicate");
check("turnstile: network error fails closed", (await reason({ fetchFn: async () => { throw new TypeError("network"); } })) === "unavailable");
check("turnstile: 500 fails closed", (await reason({ fetchFn: replyWith(500, { success: true, hostname: "example.com" }) })) === "unavailable");
check("turnstile: redirect fails closed", (await reason({ fetchFn: replyWith(302, { success: true, hostname: "example.com" }) })) === "unavailable");
check("turnstile: non-JSON reply fails closed", (await reason({ fetchFn: replyWith(200, "<html>") })) === "unavailable");
check("turnstile: wrong reply shape fails closed", (await reason({ fetchFn: replyWith(200, { success: "yes" }) })) === "unavailable");
const hang: typeof fetch = (_url, init) =>
  new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
// AbortSignal.timeout's timer does not keep Node alive on its own.
const keepAlive = setInterval(() => {}, 1000);
const t0 = Date.now();
check("turnstile: timeout fails closed", (await reason({ fetchFn: hang, timeoutMs: 50 })) === "unavailable" && Date.now() - t0 < 2000);
clearInterval(keepAlive);
check("turnstile: hostname mismatch rejected", (await reason({ expectedHostname: "demo.spike.test" })) === "hostname_mismatch");
check("turnstile: missing hostname rejected", (await reason({ fetchFn: replyWith(200, { success: true }) })) === "hostname_mismatch");
check("turnstile: action checked when expected", (await reason({ expectedAction: "submit" })) === "ok" && (await reason({ expectedAction: "login" })) === "action_mismatch");

// Nothing secret in what a caller would log.
const logged = JSON.stringify(await verifyTurnstile({ ...base, fetchFn: replyWith(200, { success: false, "error-codes": [SECRET.slice(0, 4)] }) }));
check("turnstile: result never holds secret or token", !logged.includes(SECRET) && !logged.includes(TOKEN));

// ---- Snapshot keys ----
check("key: valid host and slug", snapshotKey("demo.spike.test", "waitlist-1") === "snap:v1:demo.spike.test:waitlist-1");
for (const [host, slug, label] of [
  ["demo.spike.test", "a:b", "colon in slug"],
  ["demo.spike.test", "a/b", "slash in slug"],
  ["demo.spike.test", "", "empty slug"],
  ["demo.spike.test", "Waitlist", "uppercase slug"],
  ["demo.spike.test", "-a", "leading hyphen"],
  ["demo.spike.test", "a".repeat(65), "65-char slug"],
  ["demo.spike.test:443", "a", "port in host"],
  ["demo..test", "a", "empty host label"],
  ["", "a", "empty host"],
  [42, "a", "non-string host"],
] as const) {
  check(`key: rejects ${label}`, snapshotKey(host, slug) === null);
}

// ---- Snapshot writes and reads (in-memory KV) ----
const store = new Map<string, string>();
let puts = 0;
const kv = {
  get: async (k: string) => store.get(k) ?? null,
  put: async (k: string, v: string) => {
    puts++;
    store.set(k, v);
  },
} as unknown as SnapshotKv;

const WS = "019ade00-0000-7000-8000-000000000001";
const OTHER_WS = "019ade00-0000-7000-8000-000000000002";
const snap: Snapshot = { v: 1, workspaceId: WS, host: "demo.spike.test", slug: "demo", title: "Demo", version: 2, publishedAt: "2026-12-02T10:00:00.000Z" };

check("read: miss returns null", (await readSnapshot(kv, "demo.spike.test", "demo")) === null);
check("write: first write", (await writeSnapshot(kv, WS, snap)) === "written" && puts === 1);
check("write: same version again changes nothing", (await writeSnapshot(kv, WS, snap)) === "unchanged" && puts === 1);
check("write: older version does not replace newer", (await writeSnapshot(kv, WS, { ...snap, version: 1, title: "Old" })) === "unchanged" && (await readSnapshot(kv, "demo.spike.test", "demo"))?.title === "Demo");
check("write: newer version replaces", (await writeSnapshot(kv, WS, { ...snap, version: 3, title: "New" })) === "written" && (await readSnapshot(kv, "demo.spike.test", "demo"))?.title === "New");
check("write: bad payload is permanent", await rejectsWith(writeSnapshot(kv, WS, { ...snap, slug: "../x" }), "invalid_snapshot"));
check("write: missing payload is permanent", await rejectsWith(writeSnapshot(kv, WS, null), "invalid_snapshot"));
check("write: job workspace must match snapshot", await rejectsWith(writeSnapshot(kv, OTHER_WS, snap), "workspace_mismatch"));
check("write: system job (no workspace) refused", await rejectsWith(writeSnapshot(kv, null, snap), "workspace_mismatch"));
check("read: other slug misses", (await readSnapshot(kv, "demo.spike.test", "other")) === null);
check("read: other host misses", (await readSnapshot(kv, "other.spike.test", "demo")) === null);
check("read: invalid slug misses without a lookup", (await readSnapshot(kv, "demo.spike.test", "demo:x")) === null);
store.set("snap:v1:demo.spike.test:old", JSON.stringify({ v: 0, title: "old shape" }));
check("read: old stored shape is a miss", (await readSnapshot(kv, "demo.spike.test", "old")) === null);
store.set("snap:v1:demo.spike.test:junk", "not json");
check("read: corrupt value is a miss", (await readSnapshot(kv, "demo.spike.test", "junk")) === null);
store.set("snap:v1:demo.spike.test:moved", JSON.stringify({ ...snap, slug: "elsewhere" }));
check("read: value for another key is a miss", (await readSnapshot(kv, "demo.spike.test", "moved")) === null);

// ---- Analytics Engine data point ----
const point = viewDataPoint(WS, "spike_page", "demo");
check("view: fields", JSON.stringify(point) === JSON.stringify({ indexes: [WS], blobs: ["view", "spike_page", "demo"], doubles: [1] }));
const written: unknown[] = [];
check("view: write recorded", recordView({ writeDataPoint: (p) => void written.push(p) }, point) && written.length === 1);
const origError = console.error;
console.error = () => {};
const survived = recordView({ writeDataPoint: () => { throw new Error("boom"); } }, point);
console.error = origError;
check("view: a failing write does not throw", survived === false);

console.log(failed ? "\nSOME CHECKS FAILED" : "\nALL CHECKS PASSED");
process.exit(failed ? 1 : 0);

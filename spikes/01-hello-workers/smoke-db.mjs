// Usage: SPIKE_TOKEN=... node smoke-db.mjs <base-url>
// Checks /api/ping: insert then immediate read, read-after-write x20, validation, auth.
const base = process.argv[2];
const token = process.env.SPIKE_TOKEN;
if (!base || !token) {
  console.error("Usage: SPIKE_TOKEN=... node smoke-db.mjs <base-url>");
  process.exit(2);
}

let failed = false;
function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed = true;
}

async function timed(fn) {
  const start = performance.now();
  const res = await fn();
  return { res, ms: Math.round(performance.now() - start) };
}

const post = (body, headers = { "x-spike-token": token }) =>
  fetch(new URL("/api/ping", base), {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
const get = (id) => fetch(new URL(`/api/ping?id=${encodeURIComponent(id)}`, base));

const first = await timed(() => post({ body: "first" }));
const created = await first.res.json().catch(() => null);
check("insert 201", first.res.status === 201, `${first.res.status}, ${first.ms} ms`);
const read = await timed(() => get(created?.id ?? ""));
const row = await read.res.json().catch(() => null);
check("immediate read returns new row", row?.body === "first", `${read.ms} ms`);

const times = [];
let fresh = 0;
for (let i = 0; i < 20; i++) {
  const w = await timed(() => post({ body: `n${i}` }));
  const { id } = await w.res.json();
  const r = await timed(() => get(id));
  if ((await r.res.json()).body === `n${i}`) fresh++;
  times.push(w.ms, r.ms);
}
times.sort((a, b) => a - b);
check("20/20 read-after-write fresh", fresh === 20, `${fresh}/20`);
console.log(`warm call ms: median ${times[20]}, p95 ${times[37]}, max ${times[39]}`);

check("empty body 400", (await post({ body: "  " })).status === 400);
check("over-length body 400", (await post({ body: "x".repeat(201) })).status === 400);
check("missing token 401", (await post({ body: "x" }, {})).status === 401);
check("wrong token 401", (await post({ body: "x" }, { "x-spike-token": "nope" })).status === 401);
check("unknown id 404", (await get("019ade00-0000-7000-8000-00000000ffff")).status === 404);
check("malformed id 400", (await get("1 or 1=1")).status === 400);

process.exit(failed ? 1 : 0);

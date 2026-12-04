// Spike only. node measure.mjs <label>: 5 warm-up then 50 sequential GET /ping per region.
// Client time includes the network from this machine; server times are inside the Worker.
const label = process.argv[2] ?? "run";
const N = 50;
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const rows = [];
for (const r of ["sg", "fra", "use1"]) {
  const url = `https://papertwig-region-${r}.bhavesh-oct2k4.workers.dev/ping`;
  for (let i = 0; i < 5; i++) await (await fetch(url)).text();
  const client = [], query = [], connect = [], server = [], colos = new Set(), placed = new Set();
  let fails = 0;
  for (let i = 0; i < N; i++) {
    const t = performance.now();
    const res = await fetch(url, { cache: "no-store" });
    const body = await res.json().catch(() => null);
    client.push(performance.now() - t);
    if (!res.ok || !body) { fails++; continue; }
    colos.add(body.colo);
    placed.add(res.headers.get("cf-placement") ?? "none");
    connect.push(body.connectMs); server.push(body.totalMs);
    query.push(pct(body.queryMs, 50)); // median of the 5 queries in this request
  }
  rows.push({ label, region: r, fails,
    client_p50: Math.round(pct(client, 50)), client_p95: Math.round(pct(client, 95)),
    query_p50: pct(query, 50), query_p95: pct(query, 95),
    connect_p50: pct(connect, 50), server_p50: pct(server, 50), server_p95: pct(server, 95),
    colo: [...colos].join(","), placement: [...placed].join(",") });
}
console.table(rows);

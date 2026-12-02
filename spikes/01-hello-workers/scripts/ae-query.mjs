// Usage: node --env-file=.env scripts/ae-query.mjs [slug] [minutes]
// Counts views of one spike page in Analytics Engine via the SQL API.
// Needs CF_ACCOUNT_ID and CF_ANALYTICS_TOKEN ("Account Analytics: Read") in .env.
// The token stays on this machine; it is not a Worker secret.
const WORKSPACE_ID = "019ade00-0000-7000-8000-000000000001";
const slug = process.argv[2] ?? "demo";
const minutes = Number(process.argv[3] ?? "60");

// The SQL API takes plain text, so only strictly checked values go into the query.
if (!/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug)) throw new Error("invalid slug");
if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) throw new Error("minutes must be 1-10080");
const { CF_ACCOUNT_ID: account, CF_ANALYTICS_TOKEN: token } = process.env;
if (!account || !/^[0-9a-f]{32}$/.test(account)) throw new Error("CF_ACCOUNT_ID missing or invalid");
if (!token) throw new Error("CF_ANALYTICS_TOKEN missing");

const sql = `SELECT SUM(_sample_interval) AS views, COUNT() AS points, MAX(timestamp) AS last_view
FROM papertwig_spike_views
WHERE index1 = '${WORKSPACE_ID}' AND blob1 = 'view' AND blob2 = 'spike_page' AND blob3 = '${slug}'
  AND timestamp > NOW() - INTERVAL '${minutes}' MINUTE
FORMAT JSON`;

const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}` },
  body: sql,
});
const text = await res.text();
if (!res.ok) {
  console.error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
  process.exit(1);
}
console.log(JSON.stringify(JSON.parse(text).data, null, 2));

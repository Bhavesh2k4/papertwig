// Usage: node smoke.mjs <base-url>
// Checks the Server Component page and the route handler. Exits non-zero on failure.
const base = process.argv[2];
if (!base) {
  console.error("Usage: node smoke.mjs <base-url>");
  process.exit(2);
}

let failed = false;
function check(name, ok, detail) {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) failed = true;
}

const page = await fetch(new URL("/", base));
const html = await page.text();
check("page status 200", page.status === 200, String(page.status));
check("page rendered on server", /rendered-on-server=(<!-- -->)?true/.test(html));

const api = await fetch(new URL("/api/hello", base));
const body = await api.json().catch(() => null);
check("route status 200", api.status === 200, String(api.status));
check("route returns ok:true", body?.ok === true, JSON.stringify(body));

process.exit(failed ? 1 : 0);

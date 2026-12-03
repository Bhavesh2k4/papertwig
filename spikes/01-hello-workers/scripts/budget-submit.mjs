// Usage: node scripts/budget-submit.mjs <page-url> [count=100] [gapMs=300] [hostHeader]
// Slice 8: times the sample form's Server Action as a plain HTML post (no JavaScript),
// one request at a time. Reads the action fields from the page, then posts dummy answers
// with Cloudflare's test Turnstile token (accepted only by the test secret keys).
// Prints client-side p50/p95/max; the first request is reported on its own (cold).
// hostHeader lets a local preview serve the pages host: http://localhost:4180/p/launch demo.papertwig.link
const [url, countArg = "100", gapArg = "300", hostHeader] = process.argv.slice(2);
if (!url) throw new Error("usage: node scripts/budget-submit.mjs <page-url> [count] [gapMs] [hostHeader]");
const count = Number(countArg);
const gap = Number(gapArg);
const origin = hostHeader ? `http://${hostHeader}` : new URL(url).origin;
const extra = hostHeader ? { host: hostHeader } : {};

// node:http(s) instead of fetch: fetch drops a custom Host header.
const { request } = await import(url.startsWith("https:") ? "node:https" : "node:http");
function send(method, headers, body) {
  return new Promise((resolve, reject) => {
    const req = request(url, { method, headers }, (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

const html = (await send("GET", extra)).text;
const decode = (s) => s.replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#x27;", "'");
const hidden = [...html.matchAll(/<input type="hidden" name="([^"]+)"(?: value="([^"]*)")?\/>/g)]
  .filter(([, name]) => name.startsWith("$ACTION"))
  .map(([, name, value]) => [name, decode(value ?? "")]);
if (hidden.length === 0) throw new Error("no action fields found on the page");

const times = [];
let failures = 0;
for (let i = 0; i < count; i++) {
  const body = new FormData();
  for (const [k, v] of hidden) body.append(k, v);
  body.append("email", `budget+${i}@example.com`);
  body.append("name", "Budget check");
  body.append("topic", "general");
  body.append("message", "Slice 8 timing run");
  body.append("cf-turnstile-response", "XXXX.DUMMY.TOKEN.XXXX");
  const encoded = new Request(url, { method: "POST", body });
  const bytes = Buffer.from(await encoded.arrayBuffer());
  const headers = { ...extra, origin, "content-type": encoded.headers.get("content-type"), "content-length": bytes.length };
  const t = performance.now();
  const res = await send("POST", headers, bytes);
  const text = res.text;
  const ms = performance.now() - t;
  const ok = res.status === 200 && text.includes("Thanks, received.");
  if (!ok) failures++;
  times.push(ms);
  if (i === 0 || !ok) console.log(`#${i} ${res.status} ${ok ? "ok" : "FAILED"} ${ms.toFixed(0)} ms`);
  if (gap > 0) await new Promise((r) => setTimeout(r, gap));
}

const warm = times.slice(1).sort((a, b) => a - b);
const q = (p) => warm[Math.min(warm.length - 1, Math.ceil((p / 100) * warm.length) - 1)];
console.log(
  JSON.stringify({ count, failures, firstMs: Math.round(times[0]), p50: Math.round(q(50)), p95: Math.round(q(95)), max: Math.round(warm.at(-1)) }),
);

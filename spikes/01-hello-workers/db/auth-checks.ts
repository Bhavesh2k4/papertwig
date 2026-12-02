// Usage: node --env-file=.env db/auth-checks.ts
// Auth input, magic link, session and workspace isolation checks against DATABASE_URL
// (local Docker only). Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { createAuth, createWorkspace, SignInInput, slugify, WorkspaceInput } from "../lib/auth.ts";
import { session, verification } from "./auth-schema.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
async function rejects(p: Promise<unknown>): Promise<boolean> {
  try {
    const r = await p;
    return r === null || r === undefined;
  } catch {
    return true;
  }
}

// Input validation
check("email accepted and normalised", SignInInput.safeParse({ email: "  Ana@Example.COM " }).data?.email === "ana@example.com");
check("empty email rejected", !SignInInput.safeParse({ email: "  " }).success);
check("malformed email rejected", !SignInInput.safeParse({ email: "not-an-email" }).success);
check("missing email rejected", !SignInInput.safeParse({}).success);
check("255-char email rejected", !SignInInput.safeParse({ email: `${"a".repeat(243)}@example.com` }).success);
check("workspace name trimmed", WorkspaceInput.safeParse({ name: "  Acme  " }).data?.name === "Acme");
check("empty workspace name rejected", !WorkspaceInput.safeParse({ name: "   " }).success);
check("61-char workspace name rejected", !WorkspaceInput.safeParse({ name: "x".repeat(61) }).success);
const extra = WorkspaceInput.safeParse({ name: "a", userId: "x", organizationId: "y", slug: "z" }).data ?? {};
check("extra userId/organizationId/slug fields dropped", !("userId" in extra) && !("organizationId" in extra) && !("slug" in extra));
check("slugify basic", slugify("Acme Inc!") === "acme-inc");
check("slugify accents", slugify("Café Déjà") === "cafe-deja");
check("slugify only symbols is empty", slugify("!!! ???") === "");
check("slugify caps length at 48", slugify("a".repeat(100)).length === 48);

// Flows against local Postgres
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new Client({ connectionString: url });
await client.connect();

const BASE = "http://localhost:4173";
const sent: { email: string; url: string }[] = [];
const auth = createAuth(drizzle(client), {
  baseURL: BASE,
  secret: "checks-only-secret-0123456789abcdef0123456789abcdef",
  sendMagicLink: async ({ email, url }) => {
    sent.push({ email, url });
  },
});

let ipCounter = 0;
function headers(cookie?: string): Headers {
  const h = new Headers({ origin: BASE, "cf-connecting-ip": `203.0.113.${++ipCounter}`, "content-type": "application/json" });
  if (cookie) h.set("cookie", cookie);
  return h;
}
async function requestLink(email: string, host = "localhost:4173", ip?: string): Promise<Response> {
  const h = headers();
  h.set("host", host);
  if (ip) h.set("cf-connecting-ip", ip);
  return auth.handler(new Request(`${BASE}/api/auth/sign-in/magic-link`, {
    method: "POST",
    headers: h,
    body: JSON.stringify({ email, callbackURL: "/dashboard" }),
  }));
}
function tokenOf(link: string): string {
  return new URL(link).searchParams.get("token") ?? "";
}
async function verify(token: string): Promise<string | null> {
  const res = await auth.handler(new Request(`${BASE}/api/auth/magic-link/verify?token=${encodeURIComponent(token)}&callbackURL=%2Fdashboard`, { headers: headers() }));
  const set = res.headers.getSetCookie().find((c) => c.includes("session_token=") && !c.includes("session_token=;"));
  return set ? (set.split(";")[0] ?? null) : null;
}
async function signIn(email: string): Promise<string> {
  await requestLink(email);
  const link = sent.at(-1)?.url ?? "";
  const cookie = await verify(tokenOf(link));
  if (!cookie) throw new Error("sign-in failed");
  return cookie;
}

try {
  const run = uuidv7().slice(-12);
  const emailA = `a-${run}@example.com`;
  const emailB = `b-${run}@example.com`;

  // Magic link
  const res = await requestLink(emailA, "evil.example");
  check("magic link request accepted", res.ok);
  const link = sent.at(-1);
  check("one email sent to the address", sent.length === 1 && link?.email === emailA);
  check("link host comes from baseURL, not Host header", link !== undefined && new URL(link.url).origin === BASE);
  const token = tokenOf(link?.url ?? "");
  const stored = await drizzle(client).select().from(verification);
  check("token not stored in plain text", token.length > 0 && !stored.some((v) => v.identifier.includes(token) || v.value.includes(token)));
  const cookieA = await verify(token);
  check("verify signs up a new user and sets a session cookie", cookieA !== null);
  check("reusing the token fails", (await verify(token)) === null);
  check("session cookie is HttpOnly, Secure, SameSite=Lax, host-only", await (async () => {
    await requestLink(emailA);
    const r = await auth.handler(new Request(`${BASE}/api/auth/magic-link/verify?token=${tokenOf(sent.at(-1)?.url ?? "")}`, { headers: headers() }));
    const c = (r.headers.getSetCookie().find((x) => x.includes("session_token=")) ?? "").toLowerCase();
    return c.includes("httponly") && c.includes("secure") && c.includes("samesite=lax") && !c.includes("domain=");
  })());

  await requestLink(`  ${emailA.toUpperCase()} `.trim());
  const upperCookie = await verify(tokenOf(sent.at(-1)?.url ?? ""));
  const userA = (await auth.api.getSession({ headers: headers(cookieA ?? "") }))?.user;
  const upperUser = (await auth.api.getSession({ headers: headers(upperCookie ?? "") }))?.user;
  check("uppercase email signs in the same user", userA !== undefined && upperUser?.id === userA.id);

  await requestLink(emailA);
  const expiredToken = tokenOf(sent.at(-1)?.url ?? "");
  await client.query(`update "verification" set "expires_at" = now() - interval '1 minute' where "expires_at" > now()`);
  check("expired token fails", (await verify(expiredToken)) === null);
  check("garbage token fails", (await verify("not-a-token")) === null);

  // Rate limit: 5 magic link requests per minute per IP
  const ip = `198.51.100.${Math.floor(Math.random() * 250) + 1}`;
  const statuses: number[] = [];
  for (let i = 0; i < 6; i++) statuses.push((await requestLink(`rl-${run}-${i}@example.com`, undefined, ip)).status);
  check("6th magic link request in a minute is 429", statuses.slice(0, 5).every((s) => s === 200) && statuses[5] === 429);

  // Workspaces
  const cookieB = await signIn(emailB);
  const noSession = await createWorkspace(auth, headers(), { name: "Nobody" });
  check("create workspace without session is rejected", !noSession.ok && noSession.error === "unauthenticated");
  const wsA = await createWorkspace(auth, headers(cookieA ?? ""), { name: `Acme ${run}`, userId: "x", organizationId: "y" });
  check("A creates a workspace", wsA.ok);
  if (!wsA.ok) throw new Error("cannot continue");
  const fullA = await auth.api.getFullOrganization({ query: { organizationId: wsA.id }, headers: headers(cookieA ?? "") });
  check("A is the owner and only member", fullA?.members.length === 1 && fullA.members[0]?.userId === userA?.id && fullA.members[0]?.role === "owner");
  check("extra form fields did not change the owner", fullA?.members[0]?.userId === userA?.id);
  const dup = await createWorkspace(auth, headers(cookieB), { name: `Acme ${run}` });
  check("duplicate slug returns slug_taken", !dup.ok && dup.error === "slug_taken");
  const empty = await createWorkspace(auth, headers(cookieB), { name: "!!!" });
  check("name that slugifies to empty is rejected", !empty.ok && empty.error === "invalid");

  check("B cannot read A's workspace", await rejects(auth.api.getFullOrganization({ query: { organizationId: wsA.id }, headers: headers(cookieB) })));
  check("B cannot list A's members", await rejects(auth.api.listMembers({ query: { organizationId: wsA.id }, headers: headers(cookieB) })));
  check("B cannot make A's workspace active", await rejects(auth.api.setActiveOrganization({ body: { organizationId: wsA.id }, headers: headers(cookieB) })));
  check("B cannot rename A's workspace", await rejects(auth.api.updateOrganization({ body: { organizationId: wsA.id, data: { name: "pwned" } }, headers: headers(cookieB) })));
  check("B cannot delete A's workspace", await rejects(auth.api.deleteOrganization({ body: { organizationId: wsA.id }, headers: headers(cookieB) })));
  const listB = await auth.api.listOrganizations({ headers: headers(cookieB) });
  check("B's workspace list excludes A's", !listB.some((o) => o.id === wsA.id));
  const stillA = await auth.api.getFullOrganization({ query: { organizationId: wsA.id }, headers: headers(cookieA ?? "") });
  check("A's workspace unchanged after B's attempts", stillA?.name === `Acme ${run}`);

  // Sign out
  const tokenA = decodeURIComponent((cookieA ?? "").split("=")[1] ?? "").split(".")[0] ?? "";
  const out = await auth.handler(new Request(`${BASE}/api/auth/sign-out`, { method: "POST", headers: headers(cookieA ?? ""), body: "{}" }));
  check("sign-out succeeds", out.ok);
  const rows = await drizzle(client).select().from(session).where(eq(session.token, tokenA));
  check("session row deleted", tokenA.length > 0 && rows.length === 0);
  check("old cookie no longer works", (await auth.api.getSession({ headers: headers(cookieA ?? "") })) === null);
  check("no cookie means no session", (await auth.api.getSession({ headers: headers() })) === null);
} finally {
  await client.end();
}

process.exit(failed ? 1 : 0);

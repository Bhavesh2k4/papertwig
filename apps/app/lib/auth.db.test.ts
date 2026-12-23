import { signInCallbacks } from "@papertwig/core/badge";
import { schema } from "@papertwig/db";
import { createTestDatabase } from "@papertwig/db/test-database";
import { eq, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Auth, createAuth } from "./auth.ts";

// The whole sign-in flow through auth.handler (the HTTP entry, where Better Auth applies
// rate limits and origin checks), against a throwaway local database.

const BASE = "https://app.example";
const sent: { email: string; url: string }[] = [];
let client: Client;
let db: NodePgDatabase;
let auth: Auth;
let drop: () => Promise<void>;
let dbUrl: string;
let ipCounter = 0;
let ip: string;

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  dbUrl = t.url;
  client = new Client({ connectionString: t.url });
  await client.connect();
  db = drizzle(client);
  auth = testAuth(db);
});

// As in the Worker: one Better Auth per database client.
function testAuth(database: NodePgDatabase, signupEmails: ReadonlySet<string> | null = null): Auth {
  return createAuth(database, {
    baseURL: BASE,
    secret: "test-secret-that-is-at-least-32-characters-long",
    mcpUrl: "http://localhost:5177",
    google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
    signupEmails,
    sendMagicLink: async (data) => {
      sent.push(data);
    },
  });
}

afterAll(async () => {
  await client.end();
  await drop();
});

beforeEach(() => {
  sent.length = 0;
  // A fresh client IP per test, so rate limits from one test never leak into another.
  ip = `203.0.113.${++ipCounter}`;
});

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return auth.handler(
    new Request(`${BASE}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE,
        "cf-connecting-ip": ip,
        ...headers,
      },
      body: JSON.stringify(body),
    }),
  );
}

function get(url: string, headers: Record<string, string> = {}) {
  return auth.handler(new Request(url, { headers: { "cf-connecting-ip": ip, ...headers } }));
}

const linkBody = (email: string) => ({
  email,
  callbackURL: "/dashboard",
  errorCallbackURL: "/sign-in?via=link",
});

async function requestLink(email: string): Promise<string> {
  const res = await post("/sign-in/magic-link", linkBody(email));
  expect(res.status).toBe(200);
  const link = sent.at(-1);
  if (!link) throw new Error("no link sent");
  return link.url;
}

function sessionCookie(res: Response): string | undefined {
  return res.headers
    .getSetCookie()
    .find((c) => c.startsWith("__Secure-better-auth.session_token="));
}

describe("magic link", () => {
  it("sends a link on the app's own host that expires in 10 minutes", async () => {
    const url = new URL(await requestLink("new-person@example.test"));
    expect(url.origin).toBe(BASE);
    expect(url.pathname).toBe("/api/auth/magic-link/verify");
    const token = url.searchParams.get("token");
    expect(token).toBeTruthy();

    // Stored hashed: the raw token appears nowhere in the database.
    const rows = await db.select().from(schema.verification);
    expect(JSON.stringify(rows)).not.toContain(token);
    const minutes = rows.map((r) => (r.expiresAt.getTime() - Date.now()) / 60_000);
    expect(Math.max(...minutes)).toBeGreaterThan(9);
    expect(Math.max(...minutes)).toBeLessThanOrEqual(10);
  });

  it("signs in once with a host-only, HttpOnly, Secure, Lax cookie", async () => {
    const url = await requestLink("once@example.test");
    const res = await get(url);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${BASE}/dashboard`);
    const cookie = sessionCookie(res);
    expect(cookie).toBeDefined();
    const attrs = (cookie ?? "").toLowerCase();
    expect(attrs).toContain("httponly");
    expect(attrs).toContain("secure");
    expect(attrs).toContain("samesite=lax");
    expect(attrs).toContain("path=/");
    expect(attrs).not.toContain("domain=");

    const [user] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "once@example.test"));
    expect(user?.emailVerified).toBe(true);

    const again = await get(url);
    expect(again.headers.get("location")).toBe(`${BASE}/sign-in?via=link&error=INVALID_TOKEN`);
    expect(sessionCookie(again)).toBeUndefined();
  });

  it("refuses an expired link", async () => {
    const url = await requestLink("late@example.test");
    await db.update(schema.verification).set({ expiresAt: sql`now() - interval '1 second'` });
    const res = await get(url);
    expect(res.headers.get("location")).toMatch(
      /^https:\/\/app\.example\/sign-in\?via=link&error=/,
    );
    expect(sessionCookie(res)).toBeUndefined();
  });

  it("refuses a made-up token", async () => {
    const res = await get(
      `${BASE}/api/auth/magic-link/verify?token=nope&callbackURL=%2Fdashboard&errorCallbackURL=%2Fsign-in`,
    );
    expect(res.headers.get("location")).toMatch(/error=INVALID_TOKEN/);
    expect(sessionCookie(res)).toBeUndefined();
  });

  it("maps differently cased addresses to one user", async () => {
    await get(await requestLink("case@example.test"));
    await get(await requestLink("CASE@Example.TEST"));
    const users = await db
      .select()
      .from(schema.user)
      .where(sql`lower(${schema.user.email}) = 'case@example.test'`);
    expect(users).toHaveLength(1);
  });

  it("allows five requests a minute from one IP, then answers 429", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await post("/sign-in/magic-link", linkBody(`rate${i}@example.test`))).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(sent).toHaveLength(5);
  });

  // Phase 5 slice 2: a sign-in from the badge sends only a new account to the welcome route.
  it("sends a new account, and never an existing one, to newUserCallbackURL", async () => {
    const badge = (email: string) => ({
      ...signInCallbacks("badge"),
      email,
      errorCallbackURL: "/sign-in?via=link",
    });
    const send = async (email: string) => {
      expect((await post("/sign-in/magic-link", badge(email))).status).toBe(200);
      return sent.at(-1)?.url ?? "";
    };
    const first = await get(await send("from-badge@example.test"));
    expect(first.headers.get("location")).toBe(`${BASE}/sign-in/welcome?from=badge`);
    const again = await get(await send("from-badge@example.test"));
    expect(again.headers.get("location")).toBe(`${BASE}/dashboard`);
  });

  it("refuses a foreign newUserCallbackURL", async () => {
    const res = await post("/sign-in/magic-link", {
      ...linkBody("x@example.test"),
      newUserCallbackURL: "https://evil.example/steal",
    });
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it("refuses another site's origin and a foreign callback", async () => {
    // Better Auth checks Origin when cookies come with the request (the CSRF case).
    const foreign = await post("/sign-in/magic-link", linkBody("x@example.test"), {
      origin: "https://evil.example",
      cookie: "a=b",
    });
    expect(foreign.status).toBe(403);
    const missing = await auth.handler(
      new Request(`${BASE}/api/auth/sign-out`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "a=b", "cf-connecting-ip": ip },
        body: "{}",
      }),
    );
    expect(missing.status).toBe(403);
    const callback = await post("/sign-in/magic-link", {
      ...linkBody("x@example.test"),
      callbackURL: "https://evil.example/steal",
    });
    expect(callback.status).toBe(403);
    expect(sent).toHaveLength(0);
  });
});

describe("sign-up allowlist (production's SIGNUP_EMAILS)", () => {
  const listed = new Set(["listed@example.test"]);
  const gated = () => {
    auth = testAuth(db, listed);
  };
  const open = () => {
    auth = testAuth(db);
  };
  beforeEach(gated);
  afterAll(open);

  const usersWith = (email: string) =>
    db.select().from(schema.user).where(eq(schema.user.email, email));

  it("sends a listed address a link that makes its account", async () => {
    const res = await get(await requestLink("Listed@Example.test"));
    expect(sessionCookie(res)).toBeDefined();
    expect(await usersWith("listed@example.test")).toHaveLength(1);
  });

  it("sends no link to a new address off the list, with the same answer", async () => {
    const res = await post("/sign-in/magic-link", linkBody("stranger@example.test"));
    expect(res.status).toBe(200);
    expect(sent).toEqual([]);
  });

  it("still signs in an account made before the list", async () => {
    open();
    await get(await requestLink("early@example.test"));
    gated();
    const res = await get(await requestLink("early@example.test"));
    expect(sessionCookie(res)).toBeDefined();
  });

  it("makes no account off the list, even from a link sent before it", async () => {
    open();
    const url = await requestLink("slipped@example.test");
    gated();
    const res = await get(url);
    expect(sessionCookie(res)).toBeUndefined();
    expect(await usersWith("slipped@example.test")).toEqual([]);
  });
});

describe("per-address limit", () => {
  const otherIp = () => `198.51.100.${++ipCounter % 250}`;

  it("sends at most three links to one address in 15 minutes, from any IP", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      ip = otherIp();
      statuses.push((await post("/sign-in/magic-link", linkBody("flood@example.test"))).status);
    }
    // Every answer looks the same; only three emails go out.
    expect(statuses).toEqual([200, 200, 200, 200, 200]);
    expect(sent).toHaveLength(3);

    // The stored key is an HMAC, never the address.
    const rows = await db
      .select()
      .from(schema.rateLimit)
      .where(sql`${schema.rateLimit.key} like 'magic-link-address:%'`);
    expect(rows.some((r) => r.key.includes("flood"))).toBe(false);

    // Once the window has passed, the address gets a link again.
    await db
      .update(schema.rateLimit)
      .set({ lastRequest: sql`${schema.rateLimit.lastRequest} - ${15 * 60_000}` })
      .where(sql`${schema.rateLimit.key} like 'magic-link-address:%'`);
    ip = otherIp();
    await requestLink("flood@example.test");
    expect(sent).toHaveLength(4);
  });

  it("counts differently cased addresses as one", async () => {
    for (const email of ["Mixed@example.test", "mixed@EXAMPLE.test", "MIXED@example.test"]) {
      ip = otherIp();
      await post("/sign-in/magic-link", linkBody(email));
    }
    ip = otherIp();
    await post("/sign-in/magic-link", linkBody("mixed@example.test"));
    expect(sent).toHaveLength(3);
  });

  it("holds under parallel requests on separate connections", async () => {
    const clients = Array.from({ length: 8 }, () => new Client({ connectionString: dbUrl }));
    await Promise.all(clients.map((c) => c.connect()));
    try {
      await Promise.all(
        clients.map((c) =>
          testAuth(drizzle(c)).handler(
            new Request(`${BASE}/api/auth/sign-in/magic-link`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                origin: BASE,
                "cf-connecting-ip": otherIp(),
              },
              body: JSON.stringify(linkBody("burst@example.test")),
            }),
          ),
        ),
      );
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
    expect(sent).toHaveLength(3);
  });
});

describe("profile through Better Auth's own routes", () => {
  async function signedIn(email: string): Promise<string> {
    const res = await get(await requestLink(email));
    return (sessionCookie(res) ?? "").split(";")[0] ?? "";
  }

  async function stored(email: string) {
    const [row] = await db.select().from(schema.user).where(eq(schema.user.email, email));
    return row;
  }

  it("refuses a name or image our profile form would refuse", async () => {
    const cookie = await signedIn("profile@example.test");
    for (const body of [
      { name: "" },
      { name: "   " },
      { name: "N".repeat(61) },
      { name: "N".repeat(1_000_000) },
      { name: { a: 1 } },
      { name: 42 },
      { image: "http://example.test/a.png" },
      { image: "javascript:alert(1)" },
      { image: `https://example.test/${"a".repeat(2048)}` },
    ]) {
      const res = await post("/update-user", body, { cookie });
      expect(res.status, JSON.stringify(body).slice(0, 40)).toBe(400);
    }
    const user = await stored("profile@example.test");
    expect(user?.name).toBe("");
    expect(user?.image).toBeNull();
  });

  it("accepts a valid name (trimmed), an https image and clearing the image", async () => {
    const cookie = await signedIn("profile-ok@example.test");
    expect((await post("/update-user", { name: "  Ada  " }, { cookie })).status).toBe(200);
    expect((await stored("profile-ok@example.test"))?.name).toBe("Ada");
    const image = "https://lh3.googleusercontent.com/a/abc=s96-c";
    expect((await post("/update-user", { image }, { cookie })).status).toBe(200);
    expect((await stored("profile-ok@example.test"))?.image).toBe(image);
    expect((await post("/update-user", { image: null }, { cookie })).status).toBe(200);
    expect((await stored("profile-ok@example.test"))?.image).toBeNull();
  });

  it("ignores a name sent with a magic-link request", async () => {
    const res = await post("/sign-in/magic-link", {
      ...linkBody("named@example.test"),
      name: "Set by whoever asked",
    });
    expect(res.status).toBe(200);
    const link = sent.at(-1);
    if (!link) throw new Error("no link sent");
    await get(link.url);
    expect((await stored("named@example.test"))?.name).toBe("");
  });
});

describe("session", () => {
  it("is read from the cookie and ends on sign-out", async () => {
    const res = await get(await requestLink("session@example.test"));
    const cookie = (sessionCookie(res) ?? "").split(";")[0] ?? "";
    const headers = new Headers({ cookie });
    expect((await auth.api.getSession({ headers }))?.user.email).toBe("session@example.test");

    const out = await post("/sign-out", {}, { cookie });
    expect(out.status).toBe(200);
    expect(await auth.api.getSession({ headers })).toBeNull();
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.session)
      .innerJoin(schema.user, eq(schema.user.id, schema.session.userId))
      .where(eq(schema.user.email, "session@example.test"));
    expect(row?.n).toBe(0);
  });

  it("ignores a forged cookie", async () => {
    const headers = new Headers({ cookie: "__Secure-better-auth.session_token=forged.value" });
    expect(await auth.api.getSession({ headers })).toBeNull();
  });
});

describe("Google", () => {
  it("starts at Google with our callback and sets the state cookie", async () => {
    const res = await post("/sign-in/social", {
      provider: "google",
      callbackURL: "/dashboard",
      errorCallbackURL: "/sign-in?via=google",
    });
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    const google = new URL(url);
    expect(google.hostname).toBe("accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe(`${BASE}/api/auth/callback/google`);
    expect(google.searchParams.get("state")).toBeTruthy();
    expect(google.searchParams.get("prompt")).toBe("select_account");
    expect(res.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("refuses a callback without a valid state", async () => {
    const res = await get(`${BASE}/api/auth/callback/google?code=abc&state=forged`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain("error=");
    expect(sessionCookie(res)).toBeUndefined();
  });
});

describe("user creation", () => {
  it("refuses to create a user whose email is not verified", async () => {
    const ctx = await auth.$context;
    const created = await ctx.internalAdapter
      // As a Google sign-up with an unverified address would reach it.
      .createUser(
        { email: "unverified@example.test", name: "", emailVerified: false },
        { method: "oauth", oauth: { providerId: "google" } },
      )
      .catch(() => null);
    expect(created).toBeNull();
    const rows = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "unverified@example.test"));
    expect(rows).toHaveLength(0);
  });

  it("cuts an over-long profile name and drops a non-https image", async () => {
    const ctx = await auth.$context;
    // As a Google sign-up with an odd profile would reach it.
    await ctx.internalAdapter.createUser(
      {
        email: "odd-profile@example.test",
        name: `  ${"G".repeat(200)}  `,
        image: "http://example.test/photo.png",
        emailVerified: true,
      },
      { method: "oauth", oauth: { providerId: "google" } },
    );
    const [row] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, "odd-profile@example.test"));
    expect(row?.name).toBe("G".repeat(60));
    expect(row?.image).toBeNull();
  });
});

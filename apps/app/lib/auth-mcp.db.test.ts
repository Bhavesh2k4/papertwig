import { schema } from "@papertwig/db";
import { createTestDatabase } from "@papertwig/db/test-database";
import { eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createAuth } from "./auth.ts";

// Phase 8b slice 1: AI apps register by client metadata document (CIMD) only from known
// hosts, and a redirect from one is never followed. Through auth.handler with the app's
// real Better Auth, against a throwaway local database; the network is a stubbed fetch.

const BASE = "https://app.example";
let client: Client;
let db: NodePgDatabase;
let drop: () => Promise<void>;

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  client = new Client({ connectionString: t.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function auth() {
  return createAuth(db, {
    baseURL: BASE,
    secret: "test-secret-that-is-at-least-32-characters-long",
    mcpUrl: "https://mcp.example",
    google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
    signupEmails: null,
    sendMagicLink: async () => {},
  });
}

function authorize(clientId: string): Request {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: "https://evil.example/callback",
    scope: "read",
    state: "s",
    code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    code_challenge_method: "S256",
    resource: "https://mcp.example/mcp",
  });
  return new Request(`${BASE}/api/auth/oauth2/authorize?${params}`, {
    headers: { "sec-fetch-mode": "navigate", accept: "text/html" },
  });
}

async function registered(clientId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.oauthClient.id })
    .from(schema.oauthClient)
    .where(eq(schema.oauthClient.clientId, clientId));
  return rows.length > 0;
}

const pointsAt = (res: Response, host: string) =>
  (res.headers.get("location") ?? "").startsWith(`https://${host}`);

describe("AI app registration (CIMD)", () => {
  it("never fetches a document from a host off the allowlist, nor registers it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchSpy = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchSpy);
    const clientId = "https://evil.example/oauth/client.json";
    const res = await auth().handler(authorize(clientId));
    expect(pointsAt(res, "evil.example")).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await registered(clientId)).toBe(false);
  });

  it("does not follow a redirect from a known host, nor register the client", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const clientId = "https://claude.ai/oauth/e2e-redirect";
    const fetchSpy = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.example/oauth/client.json" },
        }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    const res = await auth().handler(authorize(clientId));
    expect(pointsAt(res, "evil.example")).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      clientId,
      expect.objectContaining({ redirect: "manual" }),
    );
    expect(await registered(clientId)).toBe(false);
  });

  it("registers a known host's valid document", async () => {
    const clientId = "https://claude.ai/oauth/e2e-valid";
    const fetchSpy = vi.fn(async () =>
      Response.json({
        client_id: clientId,
        client_name: "Claude",
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const params = new URL(authorize(clientId).url).searchParams;
    params.set("redirect_uri", "https://claude.ai/api/mcp/auth_callback");
    await auth().handler(
      new Request(`${BASE}/api/auth/oauth2/authorize?${params}`, {
        headers: { "sec-fetch-mode": "navigate", accept: "text/html" },
      }),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await registered(clientId)).toBe(true);
  });
});

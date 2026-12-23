import type { webcrypto } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type McpCaller, protectMcp, resourceMetadataUrl } from "./mcp-token.ts";

// Access tokens signed with WebCrypto (Ed25519, as Better Auth's JWT plugin signs them),
// checked against keys served at the issuer's /jwks through a stubbed fetch.

const RESOURCE = "https://mcp.example.test/mcp";
let keys: webcrypto.CryptoKeyPair;
let otherKeys: webcrypto.CryptoKeyPair;
let jwk: webcrypto.JsonWebKey;
let n = 0;

async function keyPair(): Promise<webcrypto.CryptoKeyPair> {
  const made = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]);
  if (!("privateKey" in made)) throw new Error("expected a key pair");
  return made;
}

beforeAll(async () => {
  keys = await keyPair();
  otherKeys = await keyPair();
  jwk = await crypto.subtle.exportKey("jwk", keys.publicKey);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const b64 = (value: string | Uint8Array) => Buffer.from(value).toString("base64url");

async function sign(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  key: webcrypto.CryptoKey = keys.privateKey,
): Promise<string> {
  const input = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign("Ed25519", key, new TextEncoder().encode(input));
  return `${input}.${b64(new Uint8Array(sig))}`;
}

// Each test gets its own issuer, so the verifier's JWKS cache never carries over.
function setup(
  connected: readonly string[] | null = ["read", "offline_access", "write"],
  challengeScopes?: readonly string[],
) {
  n += 1;
  const issuer = `https://app${n}.example.test/api/auth`;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url === `${issuer}/jwks`) {
        return Response.json({ keys: [{ ...jwk, kid: "k1", alg: "EdDSA", use: "sig" }] });
      }
      return new Response("not found", { status: 404 });
    }),
  );
  const seen: McpCaller[] = [];
  const handler = protectMcp(
    { issuer, resource: RESOURCE, requiredScopes: ["read"], challengeScopes },
    async () => connected,
    async (_request, caller) => {
      seen.push(caller);
      return new Response("ok");
    },
  );
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: issuer,
    aud: RESOURCE,
    sub: "user-1",
    azp: "https://claude.ai/c",
    scope: "read offline_access",
    iat: now,
    exp: now + 300,
  };
  const header = { alg: "EdDSA", typ: "at+jwt", kid: "k1" };
  const call = (token: string | null, path = "/mcp") =>
    handler(
      new Request(`https://mcp.example.test${path}`, {
        method: "POST",
        headers: token ? { authorization: `Bearer ${token}` } : {},
      }),
    );
  return { claims, header, call, seen };
}

describe("protectMcp", () => {
  it("passes a valid token on with the caller", async () => {
    const { claims, header, call, seen } = setup();
    const res = await call(await sign(header, claims));
    expect(res.status).toBe(200);
    expect(seen).toEqual([
      { userId: "user-1", clientId: "https://claude.ai/c", scopes: ["read", "offline_access"] },
    ]);
  });

  it("answers 401 with where to sign in when there is no token", async () => {
    const { call } = setup();
    const res = await call(null);
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(
      `resource_metadata="${resourceMetadataUrl(RESOURCE)}"`,
    );
    expect(resourceMetadataUrl(RESOURCE)).toBe(
      "https://mcp.example.test/.well-known/oauth-protected-resource/mcp",
    );
  });

  it.each([
    ["for another audience", { aud: "https://other.example.test/mcp" }, {}],
    ["expired", { exp: Math.floor(Date.now() / 1000) - 120 }, {}],
    ["from another issuer", { iss: "https://evil.example.test/api/auth" }, {}],
    ["a session JWT (not at+jwt)", {}, { typ: "JWT" }],
    ["without the app (azp)", { azp: undefined }, {}],
    ["without the user (sub)", { sub: undefined }, {}],
  ])("refuses a token %s with 401", async (_, claimChanges, headerChanges) => {
    const { claims, header, call, seen } = setup();
    const res = await call(
      await sign({ ...header, ...headerChanges }, { ...claims, ...claimChanges }),
    );
    expect(res.status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("refuses a token signed with another key", async () => {
    const { claims, header, call, seen } = setup();
    const res = await call(await sign(header, claims, otherKeys.privateKey));
    expect(res.status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("refuses a revoked connection with 401", async () => {
    const { claims, header, call, seen } = setup(null);
    const res = await call(await sign(header, claims));
    expect(res.status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("asks for the challenge scopes both without a token and once disconnected", async () => {
    const scope = 'scope="read offline_access"';
    const signedOut = setup(undefined, ["read", "offline_access"]);
    expect((await signedOut.call(null)).headers.get("www-authenticate")).toContain(scope);
    const gone = setup(null, ["read", "offline_access"]);
    const res = await gone.call(await sign(gone.header, gone.claims));
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(scope);
  });

  it("never reads a token from the query string", async () => {
    const { claims, header, call, seen } = setup();
    const token = await sign(header, claims);
    expect((await call(null, `/mcp?access_token=${token}`)).status).toBe(401);
    // Not even alongside a valid header.
    expect((await call(token, `/mcp?access_token=${token}`)).status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("counts a token's scopes only as far as the connection grants them now", async () => {
    // Granted publish, disconnected, then reconnected with read only: the old token
    // (still unexpired) gets read alone.
    const { claims, header, call, seen } = setup(["read"]);
    const res = await call(await sign(header, { ...claims, scope: "read write publish" }));
    expect(res.status).toBe(200);
    expect(seen.map((c) => c.scopes)).toEqual([["read"]]);
  });

  it("refuses a token whose required scope the connection no longer grants", async () => {
    const { claims, header, call, seen } = setup(["write"]);
    expect((await call(await sign(header, claims))).status).toBe(401);
    expect(seen).toEqual([]);
  });

  it("answers 403 naming the scope a token lacks", async () => {
    const { claims, header, call } = setup();
    const res = await call(await sign(header, { ...claims, scope: "offline_access" }));
    expect(res.status).toBe(403);
    expect(res.headers.get("www-authenticate")).toContain("insufficient_scope");
  });
});

import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import {
  isProfileImage,
  MAGIC_LINK_MINUTES,
  maySignUp,
  newAccountName,
  UpdateProfileInput,
} from "@papertwig/core";
import { clientHost, isAllowedClientUrl, MCP_SCOPES, mcpResource } from "@papertwig/core/mcp";
import { schema } from "@papertwig/db";
import { log } from "@papertwig/platform/log";
import { allowlistedFetch } from "@papertwig/platform/mcp-fetch";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { jwt } from "better-auth/plugins/jwt";
import { magicLink } from "better-auth/plugins/magic-link";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";

export type AuthConfig = {
  baseURL: string;
  secret: string;
  /** The MCP server's origin (MCP_URL); its /mcp endpoint is the audience of AI apps' tokens. */
  mcpUrl: string;
  google: { clientId: string; clientSecret: string };
  /** Who may create an account (core parseSignupEmails); null for anyone. */
  signupEmails: ReadonlySet<string> | null;
  // Must not send anything itself: it writes an outbox row (AGENTS.md).
  sendMagicLink: (data: { email: string; url: string }) => Promise<void>;
};

// At most this many sign-in emails to one address per window, whatever the client IP
// (security review, 2026-12-07). Over it, the request looks the same but no email is sent,
// so the answer never says anything about the address.
export const MAGIC_LINK_ADDRESS_LIMIT = { max: 3, windowMinutes: 15 } as const;

async function addressKey(secret: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(email.trim().toLowerCase()),
  );
  const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  return `magic-link-address:${hex}`;
}

// Counts one request for the address in Better Auth's rate_limit table (keyed by an HMAC
// of the address, never the address itself) in one statement, so parallel requests cannot
// slip past. The window starts at the first request. True while within the limit.
async function withinAddressLimit(
  db: NodePgDatabase,
  secret: string,
  email: string,
): Promise<boolean> {
  const { rateLimit } = schema;
  const now = Date.now();
  const expired = sql`${rateLimit.lastRequest} <= ${now - MAGIC_LINK_ADDRESS_LIMIT.windowMinutes * 60_000}::bigint`;
  const [row] = await db
    .insert(rateLimit)
    .values({ id: uuidv7(), key: await addressKey(secret, email), count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${now}::bigint else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count });
  return (row?.count ?? 1) <= MAGIC_LINK_ADDRESS_LIMIT.max;
}

/** Whether an account already exists for this address (stored lower-cased). */
async function hasUser(db: NodePgDatabase, email: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email.trim().toLowerCase()))
    .limit(1);
  return rows.length > 0;
}

const invalidProfile = (message: string) => new APIError("BAD_REQUEST", { message });

// Built per request, because the pg client behind `db` lives for one request. Takes its
// config as arguments so the database tests can run it outside workerd.
export function createAuth(db: NodePgDatabase, config: AuthConfig) {
  return betterAuth({
    appName: "Papertwig",
    baseURL: config.baseURL,
    secret: config.secret,
    // Only the app's own origin may post to auth routes or be a callback URL.
    trustedOrigins: [config.baseURL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    telemetry: { enabled: false },
    // Better Auth's session JWT route: AI apps get their tokens from the OAuth provider
    // (Phase 8b), and nothing else needs a JWT of the session.
    disabledPaths: ["/token"],
    // On in every environment (Better Auth's default is production only), stored in
    // Postgres because per-isolate memory does not hold across Workers isolates.
    rateLimit: { enabled: true, storage: "database" },
    socialProviders: {
      google: {
        clientId: config.google.clientId,
        clientSecret: config.google.clientSecret,
        prompt: "select_account",
      },
    },
    account: {
      // We only need Google to prove who someone is; keep its tokens unreadable at rest.
      encryptOAuthTokens: true,
      // Better Auth's defaults, written out because they are the account-takeover guard:
      // a Google sign-in joins an existing user only if Google says the email is verified
      // and the existing user verified it too.
      accountLinking: { enabled: true, requireLocalEmailVerified: true },
    },
    databaseHooks: {
      user: {
        create: {
          // No user with an unproven address: otherwise someone could create an account
          // in another person's name (through a Google account with an unverified email)
          // that the real owner would later be signed in to by magic link.
          before: async (user, ctx) => {
            if (user.emailVerified !== true) return false;
            // Production takes new accounts only from its list (SIGNUP_EMAILS) for now.
            if (!maySignUp(config.signupEmails, user.email)) return false;
            // A name sent with a magic-link request was chosen by whoever asked for the
            // link, who need not own the inbox; only a Google profile name is kept.
            const name = ctx?.path === "/magic-link/verify" ? "" : newAccountName(user.name);
            const image = isProfileImage(user.image ?? null) ? (user.image ?? null) : null;
            return { data: { ...user, name, image } };
          },
        },
        // Better Auth's own /update-user takes any name and image; hold it to the rules our
        // profile form uses. Undefined means "not changing"; other updates pass untouched.
        update: {
          before: async (data) => {
            const changes: { name?: string } = {};
            if (data.name !== undefined) {
              const parsed = UpdateProfileInput.safeParse({ name: data.name });
              if (!parsed.success) throw invalidProfile("Invalid name");
              changes.name = parsed.data.name;
            }
            if (data.image !== undefined && !isProfileImage(data.image)) {
              throw invalidProfile("Invalid image");
            }
            return { data: { ...data, ...changes } };
          },
        },
      },
    },
    advanced: {
      // Better Auth's production defaults, written out because under NODE_ENV=test it
      // skips the origin and callback URL checks, and the tests must run the real ones.
      // It checks Origin only on requests that carry cookies; the /sign-in/* and
      // /sign-out route handlers check it on every form post (lib/forward.ts).
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Host-only (no Domain attribute), HttpOnly, Secure, SameSite=Lax session cookie.
      useSecureCookies: true,
      // Cloudflare sets this header and replaces any value a client sends.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      database: { generateId: () => uuidv7() },
    },
    plugins: [
      magicLink({
        expiresIn: MAGIC_LINK_MINUTES * 60,
        storeToken: "hashed",
        sendMagicLink: async ({ email, url }) => {
          if (!(await withinAddressLimit(db, config.secret, email))) {
            log.warn("auth.magic_link_address_limited", {});
            return;
          }
          // No link to an address that could not make an account (the user hook would
          // refuse it). The answer looks the same, so it says nothing about the list.
          if (!maySignUp(config.signupEmails, email) && !(await hasUser(db, email))) {
            log.warn("auth.signup_closed", {});
            return;
          }
          await config.sendMagicLink({ email, url });
        },
      }),
      // AI apps connecting over MCP (Phase 8b slice 1; DECISIONS 2026-12-23). The JWT plugin
      // signs their access tokens; its session header is off. mcp() is the OAuth provider:
      // tokens are for the MCP endpoint alone. Sign-in is ours (/sign-in); /connect is the
      // consent screen with the workspace ticks. Apps identify themselves with a client
      // metadata document (cimd), fetched only from known hosts (core MCP_CLIENT_HOSTS);
      // dynamic registration stays off.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        loginPage: "/sign-in",
        consentPage: "/connect",
        resource: mcpResource(config.mcpUrl),
        scopes: [...MCP_SCOPES],
        // Better Auth is built per request here: seed the resource row once per isolate,
        // not once per request (its documented setting for Workers).
        resourceSeedScope: "process",
      }),
      cimd({
        fetchClientMetadataResource: allowlistedFetch((url) => isAllowedClientUrl(url)),
        isMetadataDocumentUrlAllowed: (url) => isAllowedClientUrl(url),
        metadataProfile: "mcp-2026-07-28",
        onClientCreated: ({ client }) => {
          log.info("mcp.client_registered", { host: clientHost(client.clientId) ?? "" });
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

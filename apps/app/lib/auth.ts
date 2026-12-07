import { schema } from "@papertwig/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";

export type AuthConfig = {
  baseURL: string;
  secret: string;
  google: { clientId: string; clientSecret: string };
  // Must not send anything itself: it writes an outbox row (AGENTS.md).
  sendMagicLink: (data: { email: string; url: string }) => Promise<void>;
};

export const MAGIC_LINK_MINUTES = 10;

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
          before: async (user) => user.emailVerified === true,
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
        sendMagicLink: ({ email, url }) => config.sendMagicLink({ email, url }),
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

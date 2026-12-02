import { APIError, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins/magic-link";
import { organization } from "better-auth/plugins/organization";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import * as schema from "../db/auth-schema.ts";

export type AuthConfig = {
  baseURL: string;
  secret: string;
  sendMagicLink: (data: { email: string; url: string }) => Promise<void>;
};

// Built per request: the pg client behind `db` lives for one request (see db/client.ts).
// Takes its config as arguments so db/auth-checks.ts can run it outside workerd.
export function createAuth(db: NodePgDatabase, config: AuthConfig) {
  return betterAuth({
    baseURL: config.baseURL,
    secret: config.secret,
    trustedOrigins: [config.baseURL],
    database: drizzleAdapter(db, { provider: "pg", schema }),
    telemetry: { enabled: false },
    // Rate limits in Postgres: per-isolate memory does not hold across Workers isolates.
    rateLimit: { enabled: true, storage: "database" },
    advanced: {
      useSecureCookies: true,
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      database: { generateId: () => uuidv7() },
    },
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: "hashed",
        sendMagicLink: ({ email, url }) => config.sendMagicLink({ email, url }),
      }),
      organization(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

export const SignInInput = z.object({
  email: z.string().trim().toLowerCase().max(254, "Use 254 characters or fewer.").pipe(z.email("Enter a valid email.")),
});

export const WorkspaceInput = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(60, "Use 60 characters or fewer."),
});

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");
}

export type CreateWorkspaceResult =
  | { ok: true; id: string }
  | { ok: false; error: "unauthenticated" | "invalid" | "slug_taken" };

// The owner is always the session user; nothing in `input` can choose the user or workspace.
export async function createWorkspace(auth: Auth, headers: Headers, input: unknown): Promise<CreateWorkspaceResult> {
  const session = await auth.api.getSession({ headers });
  if (!session) return { ok: false, error: "unauthenticated" };
  const parsed = WorkspaceInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const slug = slugify(parsed.data.name);
  if (!slug) return { ok: false, error: "invalid" };
  try {
    const org = await auth.api.createOrganization({ body: { name: parsed.data.name, slug }, headers });
    if (!org) return { ok: false, error: "invalid" };
    return { ok: true, id: org.id };
  } catch (err) {
    if (err instanceof APIError && err.body?.code === "ORGANIZATION_ALREADY_EXISTS") return { ok: false, error: "slug_taken" };
    throw err;
  }
}

import { isLocalDatabaseUrl } from "./local.ts";

// Guard for migrations on Neon, run only by the deploy workflow. Each target is pinned to
// its Neon endpoint (a hostname, not a secret), so a DATABASE_URL pasted into the wrong
// GitHub environment fails here instead of migrating the other database.
export const REMOTE_TARGETS = {
  preview: "ep-jolly-darkness-bgkt7d7l",
  production: "ep-restless-sunset-bhfp72yh",
} as const;

export type RemoteTarget = keyof typeof REMOTE_TARGETS;

export type RemoteCheck =
  | { ok: true; target: RemoteTarget; host: string; databaseUrl: string }
  | { ok: false; error: string };

// Messages never contain the URL or password.
export function checkRemoteTarget(env: Record<string, string | undefined>): RemoteCheck {
  if (env.CI !== "true") return { ok: false, error: "Remote migrations run only in CI." };
  const target = env.MIGRATE_TARGET;
  if (target !== "preview" && target !== "production") {
    return { ok: false, error: "MIGRATE_TARGET must be preview or production." };
  }
  const raw = env.DATABASE_URL;
  if (!raw) return { ok: false, error: "DATABASE_URL is not set." };
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "DATABASE_URL is not a valid URL." };
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    return { ok: false, error: "DATABASE_URL must be a postgres URL." };
  }
  if (isLocalDatabaseUrl(raw))
    return { ok: false, error: "DATABASE_URL points at a local database." };
  const endpoint = url.hostname.split(".")[0] ?? "";
  if (endpoint.endsWith("-pooler")) {
    return { ok: false, error: "Use Neon's direct host, not the -pooler host." };
  }
  if (endpoint !== REMOTE_TARGETS[target]) {
    return {
      ok: false,
      error: `DATABASE_URL is not the ${target} database (host ${url.hostname}).`,
    };
  }
  if (url.searchParams.get("sslmode") !== "verify-full") {
    return { ok: false, error: "DATABASE_URL must use sslmode=verify-full." };
  }
  return { ok: true, target, host: url.hostname, databaseUrl: raw };
}

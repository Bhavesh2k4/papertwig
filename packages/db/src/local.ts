import { z } from "zod";

// Migrate and seed refuse anything but a database on this machine. Production
// migrations get their own guarded path in Phase 1 slice 5.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const scriptsEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

export function isLocalDatabaseUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function assertLocalDatabaseUrl(url: string): void {
  if (!isLocalDatabaseUrl(url)) {
    throw new Error("Refusing to run: DATABASE_URL must point at localhost or 127.0.0.1.");
  }
}

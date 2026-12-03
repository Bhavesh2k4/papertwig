import { env } from "cloudflare:workers";
import type { HostConfig } from "./host.ts";

// Spike-only fixed values. In apps/, the workspace comes from the resolved request host
// (slice 6) or the signed-in session and the database, never from request input.
export const SPIKE_WORKSPACE_ID = "019ade00-0000-7000-8000-000000000001";

export function hostConfig(): HostConfig {
  return { appHost: new URL(env.BETTER_AUTH_URL).hostname, pagesDomain: env.PAGES_DOMAIN };
}

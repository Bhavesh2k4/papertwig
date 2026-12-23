import { mcpResource } from "@papertwig/core/mcp";
import { parseEnv } from "@papertwig/platform";
import { z } from "zod";

export type McpConfig = {
  /** The app's Better Auth issuer, which signs the access tokens. */
  issuer: string;
  /** This server's MCP endpoint, the only token audience accepted. */
  resource: string;
  /** The off switch: false answers 503 to everything. */
  on: boolean;
};

const Vars = z.object({
  APP_URL: z.url({ protocol: /^https?$/ }),
  MCP_URL: z.url({ protocol: /^https?$/ }),
  // Read as a word, not validated: anything but "on" (a typo included) switches MCP off.
  MCP_SWITCH: z.string().optional(),
});

/** The Worker's settings, or an error naming the variables that are missing or bad. */
export function readConfig(
  source: Record<string, string | undefined>,
): { ok: true; config: McpConfig } | { ok: false; error: string } {
  const parsed = parseEnv(Vars, source);
  if (!parsed.ok) return parsed;
  const { APP_URL, MCP_URL, MCP_SWITCH } = parsed.env;
  return {
    ok: true,
    config: {
      issuer: `${new URL(APP_URL).origin}/api/auth`,
      resource: mcpResource(MCP_URL),
      on: MCP_SWITCH === "on",
    },
  };
}

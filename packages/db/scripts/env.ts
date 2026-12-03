import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "@papertwig/platform";
import { scriptsEnvSchema } from "../src/local.ts";

const envFile = fileURLToPath(new URL("../../../secrets/scripts/.env", import.meta.url));

// Reads secrets/scripts/.env (git-ignored). Values already in the shell win.
export function loadScriptsEnv(): { DATABASE_URL: string } {
  if (!existsSync(envFile)) {
    throw new Error("secrets/scripts/.env not found: copy secrets/scripts/.env.example to it.");
  }
  process.loadEnvFile(envFile);
  const result = parseEnv(scriptsEnvSchema, process.env);
  if (!result.ok) throw new Error(`${result.error} (in secrets/scripts/.env)`);
  return result.env;
}

// Runs a script step and turns "no database listening" into a hint instead of a stack.
export async function runScript(step: (databaseUrl: string) => Promise<void>): Promise<void> {
  try {
    await step(loadScriptsEnv().DATABASE_URL);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ECONNREFUSED") {
      console.error("Cannot reach Postgres. Start it with `pnpm db:up` (needs Docker).");
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

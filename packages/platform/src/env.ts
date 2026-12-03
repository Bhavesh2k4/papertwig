import type { z } from "zod";

export type EnvResult<T> = { ok: true; env: T } | { ok: false; error: string };

// Validates environment values against a Zod schema. Empty strings count as missing, so
// a blank line copied from .env.example fails. The error names variables only, never
// their values, so it is safe to log.
export function parseEnv<S extends z.ZodType>(
  schema: S,
  source: Record<string, string | undefined>,
): EnvResult<z.infer<S>> {
  const cleaned: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (value !== undefined && value !== "") cleaned[name] = value;
  }
  const result = schema.safeParse(cleaned);
  if (result.success) return { ok: true, env: result.data };
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))].sort();
  return { ok: false, error: `Missing or invalid environment variables: ${names.join(", ")}` };
}

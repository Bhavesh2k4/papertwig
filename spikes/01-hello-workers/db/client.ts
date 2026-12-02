import { env } from "cloudflare:workers";
import { timingSafeEqual } from "node:crypto";

export { withDb } from "./connect.ts";

export async function spikeTokenMatches(given: string | null): Promise<boolean> {
  const expected = env.SPIKE_TOKEN;
  if (!given || !expected) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  return a.byteLength === b.byteLength && timingSafeEqual(a, b);
}

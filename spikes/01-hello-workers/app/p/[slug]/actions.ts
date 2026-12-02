"use server";

import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { verifyTurnstile } from "@/lib/turnstile.ts";

export type CheckResult = { ok: true } | { ok: false; error: string } | null;

// Checks the Turnstile token on the server. Nothing is stored in this spike.
export async function checkHuman(_prev: CheckResult, formData: FormData): Promise<CheckResult> {
  const h = await headers();
  const result = await verifyTurnstile({
    secret: env.TURNSTILE_SECRET_KEY,
    token: formData.get("cf-turnstile-response"),
    remoteIp: h.get("cf-connecting-ip"),
    expectedHostname: env.TURNSTILE_HOSTNAME,
  });
  console.log(
    JSON.stringify({
      op: "turnstile.verify",
      requestId: crypto.randomUUID(),
      result: result.ok ? "ok" : result.reason,
      codes: result.ok ? [] : result.codes,
    }),
  );
  return result.ok ? { ok: true } : { ok: false, error: "Verification failed. Please try again." };
}

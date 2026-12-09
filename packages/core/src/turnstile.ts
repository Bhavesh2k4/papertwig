import { z } from "zod";

// Server-side Turnstile check (Phase 3 slice 7), from the Phase 0 spike. Fails closed: a
// missing secret, an error, a timeout or an unexpected reply is a rejection. Never log the
// secret or the token.
// Docs: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const TIMEOUT_MS = 5000;

// Cloudflare's documented test secrets (always pass, always fail, token already spent).
// They answer with hostname "example.com", so with them only the hostname is not checked.
// Real secrets always get the hostname check.
const TEST_SECRETS = new Set([
  "1x0000000000000000000000000000000AA",
  "2x0000000000000000000000000000000AA",
  "3x0000000000000000000000000000000AA",
]);

const Token = z.string().min(1).max(2048);
const Reply = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export type TurnstileFailure = "missing_token" | "rejected" | "hostname_mismatch" | "unavailable";
export type TurnstileResult = { ok: true } | { ok: false; reason: TurnstileFailure };

export type TurnstileCheck = {
  secret: string;
  token: unknown;
  remoteIp: string | null;
  /** The host the form was answered on; the token must have been made there. */
  hostname: string;
  fetchFn?: typeof fetch;
};

export async function verifyTurnstile(check: TurnstileCheck): Promise<TurnstileResult> {
  const token = Token.safeParse(check.token);
  if (!token.success) return { ok: false, reason: "missing_token" };
  if (!check.secret) return { ok: false, reason: "unavailable" };

  let body: unknown;
  try {
    const res = await (check.fetchFn ?? fetch)(SITEVERIFY_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        secret: check.secret,
        response: token.data,
        ...(check.remoteIp ? { remoteip: check.remoteIp } : {}),
      }),
      // Workers' fetch has no "error" mode; a 3xx is not ok, so a redirect fails closed.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, reason: "unavailable" };
    body = await res.json();
  } catch {
    return { ok: false, reason: "unavailable" };
  }

  const reply = Reply.safeParse(body);
  if (!reply.success) return { ok: false, reason: "unavailable" };
  if (!reply.data.success) return { ok: false, reason: "rejected" };
  // Hostnames compare without a port: Turnstile reports the page's hostname only.
  const host = check.hostname.replace(/:\d+$/, "").toLowerCase();
  if (!TEST_SECRETS.has(check.secret) && reply.data.hostname?.toLowerCase() !== host) {
    return { ok: false, reason: "hostname_mismatch" };
  }
  return { ok: true };
}

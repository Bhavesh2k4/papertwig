import { z } from "zod";

// Server-side Turnstile check. Fails closed: any error, timeout or unexpected reply is a
// rejection. Never log the secret or the token.
// Docs: https://developers.cloudflare.com/turnstile/get-started/server-side-validation/

export const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const DEFAULT_TIMEOUT_MS = 5000;

// Tokens are at most 2048 characters.
const Token = z.string().min(1).max(2048);
const Reply = z.object({
  success: z.boolean(),
  hostname: z.string().optional(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export type TurnstileFailure = "missing_token" | "rejected" | "hostname_mismatch" | "action_mismatch" | "unavailable";
export type TurnstileResult = { ok: true } | { ok: false; reason: TurnstileFailure; codes: string[] };

export type TurnstileCheck = {
  secret: string | undefined;
  token: unknown;
  remoteIp: string | null;
  // Cloudflare's test secret keys always answer with "example.com".
  expectedHostname: string;
  expectedAction?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
};

function fail(reason: TurnstileFailure, codes: string[] = []): TurnstileResult {
  // Error codes are Cloudflare's fixed strings; keep a few, short, for logs.
  return { ok: false, reason, codes: codes.slice(0, 5).map((c) => c.slice(0, 40)) };
}

export async function verifyTurnstile(check: TurnstileCheck): Promise<TurnstileResult> {
  const token = Token.safeParse(check.token);
  if (!token.success) return fail("missing_token");
  if (!check.secret) return fail("unavailable");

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
      signal: AbortSignal.timeout(check.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) return fail("unavailable");
    body = await res.json();
  } catch {
    return fail("unavailable");
  }

  const reply = Reply.safeParse(body);
  if (!reply.success) return fail("unavailable");
  if (!reply.data.success) return fail("rejected", reply.data["error-codes"]);
  if (reply.data.hostname !== check.expectedHostname) return fail("hostname_mismatch");
  if (check.expectedAction !== undefined && reply.data.action !== check.expectedAction) return fail("action_mismatch");
  return { ok: true };
}

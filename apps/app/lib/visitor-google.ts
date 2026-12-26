import { toBase64Url } from "@papertwig/core/file-link";
import { readCookie } from "@papertwig/core/form-access";
import {
  GOOGLE_ASK_MS,
  GoogleNonce,
  isGoogleEmail,
  jsonOfBase64Url,
  openGoogleAsk,
  openNote,
  sealGoogleTicket,
  sealNote,
} from "@papertwig/core/google-email";
import {
  GOOGLE_CALLBACK_PATH,
  GOOGLE_ERRORS,
  GOOGLE_MESSAGE,
  GOOGLE_START_PATH,
  type GoogleFailure,
  type GoogleMessage,
} from "@papertwig/core/google-rules";
import { z } from "zod";

// The app's half of a visitor's "Continue with Google" (core google-email.ts). It never touches
// Better Auth: no account, no session, and Google's tokens are dropped once the email is read.
// The browser that starts must be the one that comes back: `state` is in a sealed cookie only it
// has, with the PKCE verifier. Codes and addresses are never logged.

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const COOKIE = "pt_visitor_google";
const STATE = "google/state";

export type VisitorGoogleDeps = {
  key: CryptoKey;
  /** The app's origin: where Google comes back to. */
  origin: string;
  clientId: string;
  clientSecret: string;
  fetch: typeof fetch;
  now: () => Date;
  /** An unexpected failure, by its reason only. */
  onError: (reason: string) => void;
};

const Pending = z.object({
  state: z.string(),
  verifier: z.string(),
  /** The page that asked, from its sealed note. */
  origin: z.string(),
  nonce: GoogleNonce,
  until: z.number(),
});
type Pending = z.infer<typeof Pending>;

const Claims = z.object({
  iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
  aud: z.string(),
  exp: z.number(),
  email: z.email().max(320),
  email_verified: z.boolean(),
  hd: z.string().optional(),
});

const random = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

const cookie = (deps: VisitorGoogleDeps, value: string, seconds: number) =>
  `${COOKIE}=${value}; Path=${GOOGLE_START_PATH}; Max-Age=${seconds}; HttpOnly; SameSite=Lax${
    deps.origin.startsWith("https:") ? "; Secure" : ""
  }`;

/** GET /visitor/google?ask=<note>: on to Google, when one of our pages asked. */
export async function startVisitorGoogle(
  request: Request,
  deps: VisitorGoogleDeps,
): Promise<Response> {
  const now = deps.now();
  const ask = await openGoogleAsk(deps.key, new URL(request.url).searchParams.get("ask"), now);
  if (!ask) return closing(null, { type: GOOGLE_MESSAGE, error: "failed" });
  const state = random();
  const verifier = random();
  const challenge = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const pending: Pending = {
    state,
    verifier,
    origin: ask.origin,
    nonce: ask.nonce,
    until: now.getTime() + GOOGLE_ASK_MS,
  };
  const query = new URLSearchParams({
    client_id: deps.clientId,
    redirect_uri: `${deps.origin}${GOOGLE_CALLBACK_PATH}`,
    response_type: "code",
    scope: "openid email",
    state,
    code_challenge: toBase64Url(new Uint8Array(challenge)),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return new Response(null, {
    status: 302,
    headers: {
      location: `${AUTHORIZE}?${query}`,
      "set-cookie": cookie(deps, await sealNote(deps.key, STATE, pending), GOOGLE_ASK_MS / 1000),
      "cache-control": "no-store",
    },
  });
}

/** GET /visitor/google/callback: Google's answer, handed to the page that opened the window. */
export async function finishVisitorGoogle(
  request: Request,
  deps: VisitorGoogleDeps,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const now = deps.now();
  const kept = readCookie(request.headers.get("cookie"), COOKIE);
  const pending = await openNote(deps.key, STATE, Pending, kept, now);
  if (!pending || query.get("state") !== pending.state)
    return closing(null, { type: GOOGLE_MESSAGE, error: "failed" });
  const end = (result: { ticket: string } | { error: GoogleFailure }) =>
    closing(pending.origin, { type: GOOGLE_MESSAGE, ...result }, cookie(deps, "", 0));

  const code = query.get("code");
  if (!code) return end({ error: query.get("error") === "access_denied" ? "cancelled" : "failed" });
  const claims = await claimsFor(code, pending.verifier, deps);
  if (!claims) return end({ error: "failed" });
  if (!isGoogleEmail(claims)) return end({ error: "unproved" });
  const { origin, nonce } = pending;
  const ticket = await sealGoogleTicket(deps.key, { origin, nonce, email: claims.email }, now);
  return end({ ticket });
}

/**
 * Who Google says this is. The ID token comes straight from Google over TLS, so its signature
 * need not be checked (openid.net/specs/openid-connect-core-1_0.html, 3.1.3.7).
 */
async function claimsFor(
  code: string,
  verifier: string,
  deps: VisitorGoogleDeps,
): Promise<z.infer<typeof Claims> | null> {
  try {
    const res = await deps.fetch(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: deps.clientId,
        client_secret: deps.clientSecret,
        redirect_uri: `${deps.origin}${GOOGLE_CALLBACK_PATH}`,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      deps.onError(`token ${res.status}`);
      return null;
    }
    const { id_token } = z.object({ id_token: z.string() }).parse(await res.json());
    const claims = Claims.parse(jsonOfBase64Url(id_token.split(".")[1] ?? ""));
    if (claims.aud === deps.clientId && claims.exp * 1000 > deps.now().getTime()) return claims;
    deps.onError("claims");
  } catch (err) {
    deps.onError(err instanceof Error ? err.name : "unknown");
  }
  return null;
}

/**
 * The window's last page: tells the page that opened it, on that origin only, and closes. Its
 * words show only when that page can't be reached, as on a site that cuts its windows off.
 */
export function closing(
  origin: string | null,
  message: GoogleMessage,
  setCookie?: string,
): Response {
  const script = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");
  const words =
    "error" in message && message.error === "failed"
      ? GOOGLE_ERRORS.failed
      : "Close this window and use your email instead.";
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Google · Papertwig</title>
<style>
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0; min-height: 100dvh; display: grid; place-content: center; padding: 24px; text-align: center; }
</style>
<p id="words" hidden>${words}</p>
<noscript><p>${words}</p></noscript>
<script>
const origin = ${script(origin)};
if (origin && window.opener) {
  window.opener.postMessage(${script(message)}, origin);
  window.close();
}
setTimeout(() => { document.getElementById("words").hidden = false; }, 500);
</script>
</html>`;
  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
  });
  if (setCookie) headers.set("set-cookie", setCookie);
  return new Response(html, { headers });
}

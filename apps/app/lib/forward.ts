// Helpers for the route handlers that turn a plain HTML form post into a Better Auth call.
// Kept free of Workers imports so they can be unit tested.

// A form post must come from the app's own origin. Browsers always send Origin on a
// cross-site POST, so a missing header is treated as foreign too.
export function isSameOrigin(request: Request, baseURL: string): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(baseURL).origin;
}

// Headers Better Auth needs from the browser's request: the origin (its CSRF check), the
// cookies (the session for sign-out), the client IP (rate limits) and the user agent
// (stored on the session). Nothing else is passed on.
const FORWARDED = ["origin", "cookie", "cf-connecting-ip", "user-agent"] as const;

export function authRequest(
  incoming: Request,
  baseURL: string,
  path: string,
  body: Record<string, unknown>,
): Request {
  const headers = new Headers({ "content-type": "application/json" });
  for (const name of FORWARDED) {
    const value = incoming.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Request(new URL(`/api/auth${path}`, baseURL), {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

// A 303 to `location` that carries every cookie Better Auth set (session, OAuth state).
export function redirectWithCookies(location: string, from?: Response): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const cookie of from?.headers.getSetCookie() ?? []) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

import { GoogleNonce, sealGoogleAsk } from "@papertwig/core/google-email";
import { GOOGLE_START_PATH } from "@papertwig/core/google-rules";
import { type HostSite, projectOfHost } from "./host.ts";

// GET /verify/google?n=<nonce>, in the window a page's "Continue with Google" opens: on to the
// app, with a sealed note of the host that asked (core google-email.ts). It proves nothing and
// stores nothing; the ticket that comes back is checked where it is used.

export type GoogleWindowDeps = {
  site: HostSite;
  /** False when this visitor has asked too often in the last minute. */
  allow: (key: string) => Promise<boolean>;
  key: () => Promise<CryptoKey>;
  /** The app's origin (APP_URL), or null when it is missing. */
  app: string | null;
  now: () => Date;
};

const refuse = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleGoogleWindow(
  request: Request,
  deps: GoogleWindowDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  const nonce = GoogleNonce.safeParse(new URL(request.url).searchParams.get("n"));
  if (!projectSlug || !deps.app || !nonce.success) return refuse(404, "Page not found.");
  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`google-window:${ip ?? "local"}`)))
    return refuse(429, "Too many tries at once. Please wait a minute and try again.");
  const origin = `${deps.site.protocol}//${host}`;
  const ask = await sealGoogleAsk(await deps.key(), { origin, nonce: nonce.data }, deps.now());
  return new Response(null, {
    status: 302,
    headers: {
      location: `${deps.app}${GOOGLE_START_PATH}?${new URLSearchParams({ ask })}`,
      "cache-control": "no-store",
    },
  });
}

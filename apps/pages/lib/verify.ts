import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { readCapped } from "@papertwig/core/upload";
import { hashVerifyToken, VERIFY_PATH, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";

// POST /verify/confirm: the "Confirm my email" button on a waitlist's confirmation page
// (Phase 4 slice 2). Opening the emailed link only shows the button, so a mail scanner
// that follows links confirms nothing. A plain HTML form posts the token here; the visitor
// then goes back to the confirm page with the outcome. The token is never logged, and
// only its hash is looked up, on this host's project only.

export const VERIFY_STATUS = ["confirmed", "invalid", "busy"] as const;
export type VerifyStatus = (typeof VERIFY_STATUS)[number];

export type VerifyDeps = {
  site: PagesSite;
  /** False when this visitor has tried too many times in the last minute. */
  allow: (key: string) => Promise<boolean>;
  /** Confirms the live link with this hash on this project; null when there is none. */
  verify: (projectSlug: string, tokenHash: string, now: Date) => Promise<object | null>;
  now: () => Date;
};

const BODY_BYTES = 1_024;

const notFound = () =>
  new Response("Page not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleVerify(request: Request, deps: VerifyDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? projectFromHost(deps.site, host) : null;
  if (!host || !projectSlug) return notFound();
  // Browsers send Origin on a form POST; another site cannot confirm through a visitor.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) return notFound();

  const body = await readCapped(request.body, BODY_BYTES).catch(() => null);
  const fields =
    body && body !== "too_big" ? new URLSearchParams(new TextDecoder().decode(body)) : null;
  const token = fields?.get("t") ?? "";
  if (!VERIFY_TOKEN_PATTERN.test(token)) return back("invalid");

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`verify:${ip ?? "local"}`))) return back("busy", token);

  const done = await deps.verify(projectSlug, await hashVerifyToken(token), deps.now());
  return back(done ? "confirmed" : "invalid");
}

/** To the confirm page with the outcome; the token only when the visitor may try again. */
function back(status: VerifyStatus, token?: string): Response {
  const query = new URLSearchParams(token ? { t: token, status } : { status });
  return new Response(null, {
    status: 303,
    headers: { location: `${VERIFY_PATH}?${query}`, "cache-control": "no-store" },
  });
}

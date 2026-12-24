import { log } from "@papertwig/platform/log";
import { NotFoundPage } from "@papertwig/ui/not-found";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSession } from "@/lib/server.ts";

export const metadata: Metadata = { title: "Page not found" };
// vinext adds <meta name="robots" content="noindex"> to not-found pages itself.

/** Any trouble reading the session counts as signed out, so a 404 never turns into an error. */
async function isSignedIn(): Promise<boolean> {
  // No cookies, no session: crawlers never reach the database.
  if (!(await headers()).get("cookie")) return false;
  try {
    return (await getSession()) !== null;
  } catch (err) {
    log.warn("not_found.session", { error: err instanceof Error ? err.name : "unknown" });
    return false;
  }
}

// Someone signed in goes back to the dashboard, not to the public home page and its "Sign in".
export default async function NotFound() {
  return (await isSignedIn()) ? (
    <NotFoundPage homeHref="/dashboard" homeLabel="Go to your dashboard" logoHref="/" />
  ) : (
    <NotFoundPage homeHref="/" logoHref="/" />
  );
}

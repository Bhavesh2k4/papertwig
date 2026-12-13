// The "Made with papertwig" badge on public forms and how a signup that started from it is
// recorded (Phase 5 slice 2; DECISIONS 2026-12-13). No Zod: the pages Worker renders the
// badge on every form view.
//
// The badge links to the app's landing page with a tag (`utm_source=badge`). The landing
// page passes the tag on to its Sign in link as `?from=badge`, the sign-in forms carry it,
// and Better Auth sends a new account (never an existing one) to `/sign-in/welcome`, which
// records the source on the user once. Nothing goes in a cookie and no workspace or form is
// named in the link.

/** Where a new account came from, as stored in `user.signup_source`. */
export const SIGNUP_SOURCES = ["badge"] as const;
export type SignupSource = (typeof SIGNUP_SOURCES)[number];

/** A source exactly as a link carries it, or null: anything else is ignored, never refused. */
export function readSignupSource(value: unknown): SignupSource | null {
  return SIGNUP_SOURCES.find((s) => s === value) ?? null;
}

/** Where a new account lands once Better Auth has created it, carrying its source. */
export const WELCOME_PATH = "/sign-in/welcome";

/**
 * The Better Auth callback addresses for a sign-in. A new account with a source goes to
 * the welcome route first; everyone else goes straight to the dashboard.
 */
export function signInCallbacks(source: SignupSource | null): {
  callbackURL: string;
  newUserCallbackURL?: string;
} {
  const callbackURL = "/dashboard";
  if (!source) return { callbackURL };
  return { callbackURL, newUserCallbackURL: `${WELCOME_PATH}?from=${source}` };
}

/** A sign-in page's own address with the source kept, so a retry or an error keeps it. */
export function withSignupSource(path: string, source: SignupSource | null): string {
  if (!source) return path;
  return `${path}${path.includes("?") ? "&" : "?"}from=${source}`;
}

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|[a-z0-9-]+\.localhost)$/;

/**
 * The app's origin from an APP_URL setting, or null when it is not a bare origin: https,
 * or http for a local host only. A path, query, fragment or credentials are refused.
 */
export function parseAppOrigin(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const local = LOCAL_HOST.test(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== "/") return null;
  return url.origin;
}

/** The badge's link: the app's landing page, tagged so a signup from it can be counted. */
export function badgeHref(appOrigin: string): string {
  return `${appOrigin}/?utm_source=badge&utm_medium=form`;
}

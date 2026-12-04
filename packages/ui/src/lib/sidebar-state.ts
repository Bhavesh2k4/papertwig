// The desktop sidebar remembers open or collapsed in a cookie on the app host. Kept out
// of sidebar.tsx (a client module) so a Server Component can read the value too.
export const SIDEBAR_COOKIE = "sidebar_state";
export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

/** Open unless the cookie says exactly "false"; a missing or odd value means open. */
export function sidebarOpenFromCookie(value: string | undefined): boolean {
  return value !== "false";
}

export function sidebarCookie(open: boolean): string {
  return `${SIDEBAR_COOKIE}=${open}; Path=/; Max-Age=${SIDEBAR_COOKIE_MAX_AGE}; SameSite=Lax`;
}

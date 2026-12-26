// What a page's own script needs of "Continue with Google" (google-email.ts), free of Zod, which
// must not reach the public form's browser code.

/** On every pages host: opens the window. */
export const GOOGLE_WINDOW_PATH = "/verify/google";
/** On the app. The callback is an "Authorized redirect URI" in Google Cloud. */
export const GOOGLE_START_PATH = "/visitor/google";
export const GOOGLE_CALLBACK_PATH = "/visitor/google/callback";

/** What the window posts to the page that opened it. */
export const GOOGLE_MESSAGE = "papertwig:google";
export type GoogleMessage = { type: typeof GOOGLE_MESSAGE } & (
  | { ticket: string }
  | { error: GoogleFailure }
);
/** `unproved`: a Google account on an address Google can't vouch for (isGoogleEmail). */
export type GoogleFailure = "cancelled" | "failed" | "unproved";

export const GOOGLE_ERRORS = {
  failed: "Google did not work this time. Try again, or use your email.",
  unproved: "Google can't confirm this address. Use your email instead.",
  blocked: "Google's window can't open here. Use your email instead.",
} as const;

/** One press of the button: random, and made by the page. */
export const GOOGLE_NONCE = /^[0-9a-f]{32}$/;

// What the webhook Server Actions return. A "use server" file may export only async
// functions, so the type and the starting value live here.
export type WebhookState = {
  status: "idle" | "error" | "done";
  /** An error about the whole form, such as the plan's limit. */
  message?: string;
  /** The URL field's error, and what was typed, put back after an error. */
  urlError?: string;
  url?: string;
  /** A new signing secret, shown once. */
  secret?: string;
};

export const initialWebhookState: WebhookState = { status: "idle" };

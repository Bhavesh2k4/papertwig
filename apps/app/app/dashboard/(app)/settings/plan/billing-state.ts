// What the Plan page's billing actions return. A "use server" file may export only async
// functions, so the type and the starting value live here. "go" carries the provider's
// page (checked to be Dodo's in lib/billing/dodo.ts); the browser goes there.
export type BillingState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "go"; url: string };

export const IDLE: BillingState = { status: "idle" };

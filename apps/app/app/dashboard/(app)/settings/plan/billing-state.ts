// What the Plan page's billing actions return. A "use server" file may export only async
// functions, so the types and starting values live here. "go" carries the provider's
// page (checked to be Dodo's in billing dodo.ts); the browser goes there.
export type BillingState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "go"; url: string };

export const IDLE: BillingState = { status: "idle" };

/** A subscriber's switch, or keeping a plan (lib/billing/manage.ts). */
export type ManageState =
  | { status: "idle" }
  | { status: "done"; message: string }
  | { status: "error"; message: string };

export const MANAGE_IDLE: ManageState = { status: "idle" };

/** What a switch would do, shown before it is confirmed. `at` is already a long date. */
export type PreviewState =
  | { status: "now"; amount: string }
  | { status: "period_end"; at: string }
  | { status: "error"; message: string };

/** What a change to the extra custom domains does (lib/billing/extra-domains.ts). Dates are long. */
export type ExtrasPreviewState =
  | { status: "free"; more: number; until: string; price: string }
  | { status: "now"; more: number; amount: string; price: string }
  | { status: "fewer"; fewer: number; at: string | null }
  | { status: "keep"; count: number }
  | { status: "error"; message: string };

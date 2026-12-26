// The only place plan prices and limits live (AGENTS.md). Numbers approved by the owner on
// 2026-12-23 and 24 (Phase 9); why they are what they are: DECISIONS.md and
// PRODUCT.md "Plans". No Zod here, so client components may import it. No plan limits
// emails (owner, 2026-12-24).

export type PlanKey = "free" | "starter" | "pro";

// The account pays, not the workspace (owner, 2026-12-16): these limits cover all of a
// person's workspaces together, people in them or invited included (Phase 6b slice 3b).
export type Limits = {
  /** People the account may invite, across all its workspaces. More are an add-on. */
  invites: number;
  projects: number;
  /** Per calendar month (UTC). Waitlist signups are responses. */
  responses: number;
  /**
   * Responses past the month's that are still taken (owner, 2026-12-24); with this many the
   * account's forms close. Where a larger plan exists they are locked, counted over all
   * months, until an upgrade; on the largest they show, and the count is the month's
   * (locksExtra).
   */
  extraResponses: number;
  /** Per calendar month (UTC). Loads of public pages and widget content. */
  views: number;
  testimonials: number;
  customDomains: number;
  webhooks: number;
  /** Bytes of uploads and signatures kept, in total. */
  storageBytes: number;
  /** Bytes, largest single uploaded file. */
  fileBytes: number;
  /** Bytes, all files in one submission together. */
  submissionFileBytes: number;
  /**
   * MCP tool calls (Phase 8b), per owning account, shared by all its connections. Per
   * minute: counted at the edge (apps/mcp cloudflare.config.ts repeats these numbers, and
   * its test keeps them equal). Per day: UTC, counted in Postgres.
   */
  mcpCallsPerMinute: number;
  mcpCallsPerDay: number;
};

/**
 * Features only paid plans have (owner, 2026-12-12: Starter and up). Form features;
 * emailing an idea's voters when a changelog post ships it (Phase 7 slice 7) or weekly
 * (slice 8); an email to the owners on every response (owner, 2026-12-24); and connecting an
 * AI (Phase 8b). The server checks these at publish and before each email; the public page
 * drops a form feature the workspace no longer has (form-access.ts withPlan). Form passwords
 * and QR designs are on every plan (owner, 2026-12-23).
 */
export const PAID_FEATURES = [
  "logo",
  "redirect",
  "previewImage",
  "favicon",
  "savedAnswers",
  "responseAlert",
  "thankYouEmail",
  "verifyEmail",
  "verifiedPurchase",
  "testimonialInvites",
  "ownLoader",
  "shippedEmails",
  "feedbackDigest",
  "banners",
  "mcp",
] as const;
export type PaidFeature = (typeof PAID_FEATURES)[number];

export const FEATURE_NAMES: Readonly<Record<PaidFeature, string>> = {
  logo: "Logo",
  redirect: "A button or redirect on an ending",
  previewImage: "Share image",
  favicon: "Favicon",
  savedAnswers: "Keep unfinished answers",
  responseAlert: "Email on every response",
  thankYouEmail: "Thank-you email to responders",
  verifyEmail: "Verify email with a code",
  verifiedPurchase: "Verified purchase on testimonials",
  testimonialInvites: "Invite customers by email to leave a testimonial",
  ownLoader: "Your own logo on the loading screen",
  shippedEmails: "Email voters when their idea ships",
  feedbackDigest: "Weekly email to voters",
  banners: "Banners on the feedback board",
  mcp: "Connect your own AI (MCP)",
};

export type Plan = {
  key: PlanKey;
  name: string;
  /** Display prices in US cents. What is charged is set in the payment provider (Phase 6). */
  price: { monthly: number; yearly: number };
  limits: Limits;
  badgeRemovable: boolean;
  /** The paid features this plan has. */
  features: readonly PaidFeature[];
  /**
   * Add-on (Phase 6 slice 6, owner 2026-12-16): US cents per custom domain above the
   * included number, per billing period of the plan it is added to.
   */
  extraDomainPrice: { monthly: number; yearly: number } | null;
  /**
   * Add-on (Phase 6b slice 4; owner, 2026-12-17): US cents per seat above the included
   * invites, per billing period of the plan it is added to.
   */
  extraSeatPrice: { monthly: number; yearly: number } | null;
};

/** What is sold per unit on top of a plan: custom domains (Pro) and seats (Starter, Pro). */
export type ExtraKind = "domains" | "seats";

/** The price of one extra of `kind` on `plan`, or null when the plan doesn't sell it. */
export function extraPriceOf(
  plan: PlanKey,
  kind: ExtraKind,
): { monthly: number; yearly: number } | null {
  return kind === "domains" ? PLANS[plan].extraDomainPrice : PLANS[plan].extraSeatPrice;
}

/**
 * The most extra seats an account may buy (owner, 2026-12-17): enough for a small team,
 * and a bound on a mistake or abuse.
 */
export const MAX_EXTRA_SEATS = 20;

const EXTRA_SEAT_PRICE = { monthly: 300, yearly: 2_500 };

/**
 * The most workspaces one account may own, on every plan (owner, 2026-12-24): a bound on
 * abuse, not something a plan sells.
 */
export const MAX_WORKSPACES = 20;

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const PLANS: Readonly<Record<PlanKey, Plan>> = {
  free: {
    key: "free",
    name: "Free",
    price: { monthly: 0, yearly: 0 },
    limits: {
      invites: 0,
      projects: 1,
      responses: 1_000,
      extraResponses: 5_000,
      views: 50_000,
      testimonials: 15,
      customDomains: 0,
      webhooks: 1,
      storageBytes: 1 * GB,
      fileBytes: 10 * MB,
      submissionFileBytes: 25 * MB,
      mcpCallsPerMinute: 0,
      mcpCallsPerDay: 0,
    },
    badgeRemovable: false,
    features: [],
    extraDomainPrice: null,
    extraSeatPrice: null,
  },
  starter: {
    key: "starter",
    name: "Starter",
    price: { monthly: 1_200, yearly: 12_000 },
    limits: {
      invites: 3,
      projects: 3,
      responses: 10_000,
      extraResponses: 25_000,
      views: 250_000,
      testimonials: 1_000,
      customDomains: 1,
      webhooks: 3,
      storageBytes: 10 * GB,
      fileBytes: 25 * MB,
      submissionFileBytes: 100 * MB,
      // Starting points, to measure during Phase 8b (phase file).
      mcpCallsPerMinute: 30,
      mcpCallsPerDay: 1_000,
    },
    badgeRemovable: true,
    features: PAID_FEATURES,
    extraDomainPrice: null,
    extraSeatPrice: EXTRA_SEAT_PRICE,
  },
  pro: {
    key: "pro",
    name: "Pro",
    price: { monthly: 2_900, yearly: 29_000 },
    limits: {
      invites: 10,
      projects: 20,
      responses: 25_000,
      extraResponses: 50_000,
      views: 1_000_000,
      testimonials: 10_000,
      customDomains: 5,
      webhooks: 5,
      storageBytes: 100 * GB,
      fileBytes: 25 * MB,
      submissionFileBytes: 100 * MB,
      mcpCallsPerMinute: 60,
      mcpCallsPerDay: 5_000,
    },
    badgeRemovable: true,
    features: PAID_FEATURES,
    extraDomainPrice: { monthly: 300, yearly: 2_500 },
    extraSeatPrice: EXTRA_SEAT_PRICE,
  },
};

/** The plan above this one, to offer as the upgrade; null for the largest. */
export function nextPlan(plan: PlanKey): Plan | null {
  if (plan === "free") return PLANS.starter;
  return plan === "starter" ? PLANS.pro : null;
}

/**
 * Whether responses past the month's are locked until an upgrade. The largest plan has none
 * above it, so there they show, with a note to contact us (owner, 2026-12-24).
 */
export function locksExtra(plan: PlanKey): boolean {
  return nextPlan(plan) !== null;
}

/** Responses a month before new ones are locked; null on the plan that locks none. */
export function lockedPast(plan: PlanKey): number | null {
  return locksExtra(plan) ? PLANS[plan].limits.responses : null;
}

export function hasFeature(plan: PlanKey, feature: PaidFeature): boolean {
  return PLANS[plan].features.includes(feature);
}

/** Monthly metrics kept in the usage counter. Others are counted from their own rows. */
export const USAGE_METRICS = ["responses", "views"] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

/** The usage period a moment falls in: its calendar month in UTC, as "2026-12". */
export function currentPeriod(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${month}`;
}

export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

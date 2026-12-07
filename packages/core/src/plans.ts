// The only place plan prices and limits live (AGENTS.md). Numbers set by the owner on
// 2026-12-07; why they are what they are: docs/research/limits-and-costs.md and
// PRODUCT.md "Plans". No Zod here, so client components may import it.

export type PlanKey = "free" | "starter" | "pro";

export type Limits = {
  projects: number;
  /** Per calendar month (UTC). Waitlist signups are responses. */
  responses: number;
  /** Per calendar month (UTC). Loads of public pages and widget content. */
  views: number;
  /** Per calendar month (UTC). Verification and instant emails; not digests or sign-in. */
  emails: number;
  testimonials: number;
  customDomains: number;
  webhooks: number;
};

export type Plan = {
  key: PlanKey;
  name: string;
  /** Display prices in US cents. What is charged is set in the payment provider (Phase 6). */
  price: { monthly: number; yearly: number };
  limits: Limits;
  badgeRemovable: boolean;
  /** Add-on sold in Phase 6: more emails per month. */
  emailPack: { emails: number; price: number } | null;
  /** Add-on sold in Phase 6: price per custom domain above the included number. */
  extraDomainPrice: number | null;
};

const EMAIL_PACK = { emails: 5_000, price: 500 };

export const PLANS: Readonly<Record<PlanKey, Plan>> = {
  free: {
    key: "free",
    name: "Free",
    price: { monthly: 0, yearly: 0 },
    limits: {
      projects: 1,
      responses: 1_000,
      views: 50_000,
      emails: 100,
      testimonials: 15,
      customDomains: 0,
      webhooks: 0,
    },
    badgeRemovable: false,
    emailPack: null,
    extraDomainPrice: null,
  },
  starter: {
    key: "starter",
    name: "Starter",
    price: { monthly: 900, yearly: 8_400 },
    limits: {
      projects: 3,
      responses: 10_000,
      views: 250_000,
      emails: 5_000,
      testimonials: 1_000,
      customDomains: 1,
      webhooks: 1,
    },
    badgeRemovable: true,
    emailPack: EMAIL_PACK,
    extraDomainPrice: null,
  },
  pro: {
    key: "pro",
    name: "Pro",
    price: { monthly: 1_900, yearly: 18_000 },
    limits: {
      projects: 20,
      responses: 100_000,
      views: 2_000_000,
      emails: 20_000,
      testimonials: 10_000,
      customDomains: 5,
      webhooks: 5,
    },
    badgeRemovable: true,
    emailPack: EMAIL_PACK,
    extraDomainPrice: 200,
  },
};

/** Monthly metrics kept in the usage counter. Others are counted from their own rows. */
export const USAGE_METRICS = ["responses", "views", "emails"] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

/** The usage period a moment falls in: its calendar month in UTC, as "2026-12". */
export function currentPeriod(now: Date): string {
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${now.getUTCFullYear()}-${month}`;
}

export const PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

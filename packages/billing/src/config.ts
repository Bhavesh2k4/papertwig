import type { BillingInterval, PaidPlanKey } from "@papertwig/core/billing";
import type { ExtraKind } from "@papertwig/core/plans";
import { parseEnv } from "@papertwig/platform";
import { z } from "zod";

// The app Worker's billing settings (cloudflare.config.ts). All or none: with none, billing
// is off and the Plan page says paid plans are not on sale yet; with some, it is off too
// and the missing names are logged. Product ids differ between test and live mode. Apart
// from those six, two pairs of add-ons, each both or neither (with neither, that extra is
// not on sale): extra custom domains (Phase 6 slice 6) and extra seats (Phase 6b slice 4).

export type DodoEnvironment = "test_mode" | "live_mode";

export type BillingConfig = {
  apiKey: string;
  environment: DodoEnvironment;
  products: Readonly<Record<PaidPlanKey, Readonly<Record<BillingInterval, string>>>>;
  /** Each extra's add-on for each interval; null while that extra is not on sale. */
  addons: Readonly<Record<ExtraKind, Readonly<Record<BillingInterval, string>> | null>>;
};

export const BILLING_VARS = [
  "DODO_PAYMENTS_API_KEY",
  "DODO_PAYMENTS_ENVIRONMENT",
  "DODO_PRODUCT_STARTER_MONTHLY",
  "DODO_PRODUCT_STARTER_YEARLY",
  "DODO_PRODUCT_PRO_MONTHLY",
  "DODO_PRODUCT_PRO_YEARLY",
] as const;

/** Each extra's pair of add-on variables, monthly then yearly. */
const ADDON_PAIRS = {
  domains: ["DODO_ADDON_DOMAIN_MONTHLY", "DODO_ADDON_DOMAIN_YEARLY"],
  seats: ["DODO_ADDON_SEAT_MONTHLY", "DODO_ADDON_SEAT_YEARLY"],
} as const;

export const ADDON_VARS = [...ADDON_PAIRS.domains, ...ADDON_PAIRS.seats] as const;

const ProductId = z.string().regex(/^pdt_[A-Za-z0-9_-]{1,100}$/);
const AddonId = z.string().regex(/^adn_[A-Za-z0-9_-]{1,100}$/);

type AddonResult =
  | { ok: true; ids: Readonly<Record<BillingInterval, string>> | null }
  | { ok: false; error: string };

/** One extra's add-ons: both, or neither (not on sale). */
function addonPair(
  source: Partial<Record<string, string>>,
  [monthly, yearly]: readonly [string, string],
): AddonResult {
  if (!source[monthly] && !source[yearly]) return { ok: true, ids: null };
  const parsed = parseEnv(z.object({ [monthly]: AddonId, [yearly]: AddonId }), source);
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const ids = { monthly: parsed.env[monthly], yearly: parsed.env[yearly] };
  return ids.monthly && ids.yearly
    ? { ok: true, ids: { monthly: ids.monthly, yearly: ids.yearly } }
    : { ok: false, error: `Missing or invalid environment variables: ${monthly}, ${yearly}` };
}

const BillingEnv = z
  .object({
    DODO_PAYMENTS_API_KEY: z.string().min(1),
    DODO_PAYMENTS_ENVIRONMENT: z.enum(["test_mode", "live_mode"]),
    DODO_PRODUCT_STARTER_MONTHLY: ProductId,
    DODO_PRODUCT_STARTER_YEARLY: ProductId,
    DODO_PRODUCT_PRO_MONTHLY: ProductId,
    DODO_PRODUCT_PRO_YEARLY: ProductId,
  })
  // Dodo's keys say their mode (dodo_test_, dodo_live_); untagged older keys pass. A key of
  // the other mode would only fail at Dodo, so it is refused here, where the name is logged.
  .refine(
    (env) => {
      const key = env.DODO_PAYMENTS_API_KEY;
      if (env.DODO_PAYMENTS_ENVIRONMENT === "test_mode") return !key.startsWith("dodo_live_");
      return !key.startsWith("dodo_test_");
    },
    { path: ["DODO_PAYMENTS_API_KEY"] },
  );

export type BillingConfigResult =
  | { status: "on"; config: BillingConfig }
  | { status: "off" }
  | { status: "invalid"; error: string };

export function parseBillingConfig(
  source: Partial<Record<(typeof BILLING_VARS)[number] | (typeof ADDON_VARS)[number], string>>,
): BillingConfigResult {
  if (BILLING_VARS.every((name) => !source[name])) return { status: "off" };
  const parsed = parseEnv(BillingEnv, source);
  if (!parsed.ok) return { status: "invalid", error: parsed.error };
  const env = parsed.env;
  const domains = addonPair(source, ADDON_PAIRS.domains);
  if (!domains.ok) return { status: "invalid", error: domains.error };
  const seats = addonPair(source, ADDON_PAIRS.seats);
  if (!seats.ok) return { status: "invalid", error: seats.error };
  return {
    status: "on",
    config: {
      apiKey: env.DODO_PAYMENTS_API_KEY,
      environment: env.DODO_PAYMENTS_ENVIRONMENT,
      products: {
        starter: {
          monthly: env.DODO_PRODUCT_STARTER_MONTHLY,
          yearly: env.DODO_PRODUCT_STARTER_YEARLY,
        },
        pro: { monthly: env.DODO_PRODUCT_PRO_MONTHLY, yearly: env.DODO_PRODUCT_PRO_YEARLY },
      },
      addons: { domains: domains.ids, seats: seats.ids },
    },
  };
}

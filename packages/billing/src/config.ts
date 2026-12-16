import type { BillingInterval, PaidPlanKey } from "@papertwig/core/billing";
import { parseEnv } from "@papertwig/platform";
import { z } from "zod";

// The app Worker's billing settings (cloudflare.config.ts). All or none: with none, billing
// is off and the Plan page says paid plans are not on sale yet; with some, it is off too
// and the missing names are logged. Product ids differ between test and live mode.

export type DodoEnvironment = "test_mode" | "live_mode";

export type BillingConfig = {
  apiKey: string;
  environment: DodoEnvironment;
  products: Readonly<Record<PaidPlanKey, Readonly<Record<BillingInterval, string>>>>;
};

export const BILLING_VARS = [
  "DODO_PAYMENTS_API_KEY",
  "DODO_PAYMENTS_ENVIRONMENT",
  "DODO_PRODUCT_STARTER_MONTHLY",
  "DODO_PRODUCT_STARTER_YEARLY",
  "DODO_PRODUCT_PRO_MONTHLY",
  "DODO_PRODUCT_PRO_YEARLY",
] as const;

const ProductId = z.string().regex(/^pdt_[A-Za-z0-9_-]{1,100}$/);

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
  source: Partial<Record<(typeof BILLING_VARS)[number], string>>,
): BillingConfigResult {
  if (BILLING_VARS.every((name) => !source[name])) return { status: "off" };
  const parsed = parseEnv(BillingEnv, source);
  if (!parsed.ok) return { status: "invalid", error: parsed.error };
  const env = parsed.env;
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
    },
  };
}

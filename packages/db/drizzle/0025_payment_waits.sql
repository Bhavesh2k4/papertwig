ALTER TABLE "subscription" ADD COLUMN "status_since" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "payment_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "pending_plan_key" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "pending_interval" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "pending_payment_id" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "pending_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "upgrade_failed_plan_key" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "upgrade_failed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_pending" CHECK (("subscription"."pending_plan_key" is null and "subscription"."pending_interval" is null and "subscription"."pending_payment_id" is null and "subscription"."pending_since" is null) or ("subscription"."pending_plan_key" in ('starter', 'pro') and "subscription"."pending_interval" in ('monthly', 'yearly') and "subscription"."pending_payment_id" is not null and "subscription"."pending_since" is not null));--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_upgrade_failed" CHECK (("subscription"."upgrade_failed_plan_key" is null and "subscription"."upgrade_failed_at" is null) or ("subscription"."upgrade_failed_plan_key" in ('starter', 'pro') and "subscription"."upgrade_failed_at" is not null));--> statement-breakpoint
-- A payment already failing when this ships: its week of grace starts now (core planOf).
UPDATE "subscription" SET "payment_failed_at" = now() WHERE "status" IN ('past_due', 'on_hold');

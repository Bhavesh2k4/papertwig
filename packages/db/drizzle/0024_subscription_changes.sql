ALTER TABLE "subscription" ADD COLUMN "interval" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "cancel_at_period_end" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "scheduled_plan_key" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "scheduled_interval" text;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_interval" CHECK ("subscription"."interval" in ('monthly', 'yearly'));--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_scheduled" CHECK (("subscription"."scheduled_plan_key" is null and "subscription"."scheduled_interval" is null and "subscription"."scheduled_at" is null) or ("subscription"."scheduled_plan_key" in ('starter', 'pro') and "subscription"."scheduled_interval" in ('monthly', 'yearly') and "subscription"."scheduled_at" is not null));
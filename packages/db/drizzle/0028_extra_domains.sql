ALTER TABLE "subscription" ADD COLUMN "scheduled_extra_domains" integer;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "extra_domains" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- A switch already waiting has no extra domains (none were sold before this).
UPDATE "subscription" SET "scheduled_extra_domains" = 0 WHERE "scheduled_plan_key" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_extra_domains" CHECK ("subscription"."extra_domains" between 0 and 1000);--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_scheduled_extra_domains" CHECK (("subscription"."scheduled_plan_key" is null) = ("subscription"."scheduled_extra_domains" is null) and coalesce("subscription"."scheduled_extra_domains", 0) between 0 and 1000);
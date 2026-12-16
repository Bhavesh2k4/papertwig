ALTER TABLE "billing_customer" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "checked_at" timestamp with time zone;
CREATE TABLE "billing_event" (
	"provider" text NOT NULL,
	"event_id" text NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "billing_event_provider_event_id_pk" PRIMARY KEY("provider","event_id")
);
--> statement-breakpoint
ALTER TABLE "subscription" DROP CONSTRAINT "subscription_status";--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_status" CHECK ("subscription"."status" in ('pending', 'active', 'on_hold', 'paused', 'cancelled', 'failed', 'expired', 'past_due'));
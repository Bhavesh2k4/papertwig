ALTER TABLE "board" ADD COLUMN "digests_on" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "digest_week" date;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "digest_cursor" uuid;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "digest_sent" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "digest_stopped_at" timestamp with time zone;
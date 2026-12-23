ALTER TABLE "testimonial" DROP CONSTRAINT "testimonial_status";--> statement-breakpoint
ALTER TABLE "voter" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "submission" ADD COLUMN "join_ref" text;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "verify_held_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "voter_held_idx" ON "voter" USING btree ("workspace_id","held_at") WHERE "voter"."held_at" is not null;--> statement-breakpoint
CREATE INDEX "submission_over_quota_idx" ON "submission" USING btree ("workspace_id","created_at","id") WHERE "submission"."status" = 'over_quota';--> statement-breakpoint
CREATE INDEX "testimonial_over_quota_idx" ON "testimonial" USING btree ("workspace_id","created_at","id") WHERE "testimonial"."status" = 'over_quota';--> statement-breakpoint
CREATE INDEX "waitlist_entry_held_idx" ON "waitlist_entry" USING btree ("workspace_id","created_at") WHERE "waitlist_entry"."verify_held_at" is not null;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_join_ref" CHECK ("submission"."join_ref" ~ '^[0-9a-hjkmnp-tv-z]{10}$');--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_status" CHECK ("testimonial"."status" in ('pending', 'approved', 'rejected', 'over_quota'));
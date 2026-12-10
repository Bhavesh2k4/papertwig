-- Phase 3 slice 9: when the owners' email alert took a response. Rows from before are filled
-- in with their created_at, so the first alert after this migration never reports old ones.
ALTER TABLE "submission" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
UPDATE "submission" SET "alerted_at" = "created_at";--> statement-breakpoint
CREATE INDEX "submission_unalerted_idx" ON "submission" USING btree ("workspace_id","form_id") WHERE "submission"."status" = 'accepted' and "submission"."alerted_at" is null;

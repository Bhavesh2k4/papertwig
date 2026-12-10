-- Phase 3 slice 8: whether a response has added to the monthly usage. Rows from before are
-- filled in from their status (accepted and over_quota were counted, spam was not).
ALTER TABLE "submission" ADD COLUMN "counted" boolean;--> statement-breakpoint
UPDATE "submission" SET "counted" = ("status" <> 'spam');--> statement-breakpoint
ALTER TABLE "submission" ALTER COLUMN "counted" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_counted" CHECK ("submission"."status" = 'spam' or "submission"."counted");

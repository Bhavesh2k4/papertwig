-- Phase 8 slice 4: the owner's tags on a testimonial (never shown on a wall), at most 10.
-- Existing rows have none.
ALTER TABLE "testimonial" ADD COLUMN "tags" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_tags" CHECK (cardinality("testimonial"."tags") <= 10);
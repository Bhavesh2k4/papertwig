-- Phase 8 slice 8: a testimonial's optional YouTube or Loom video, kept as its provider and
-- id only (both or neither, the id in its provider's format). Existing rows have neither.
ALTER TABLE "testimonial" ADD COLUMN "video_provider" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "video_id" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_video" CHECK (("testimonial"."video_provider" is null) = ("testimonial"."video_id" is null) and ("testimonial"."video_provider" <> 'youtube' or "testimonial"."video_id" ~ '^[A-Za-z0-9_-]{11}$') and ("testimonial"."video_provider" <> 'loom' or "testimonial"."video_id" ~ '^[0-9a-f]{32}$'));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_video_provider" CHECK ("testimonial"."video_provider" in ('youtube', 'loom'));
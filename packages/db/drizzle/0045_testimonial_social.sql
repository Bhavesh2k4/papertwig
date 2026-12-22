-- Phase 8 slice 6: a testimonial can be a social post the owner added by hand, with its
-- platform, link (one per project), date and optional handle, and no rating. Existing
-- rows all have a rating and another source, so they pass every new check.
ALTER TABLE "testimonial" DROP CONSTRAINT "testimonial_source";--> statement-breakpoint
ALTER TABLE "testimonial" ALTER COLUMN "rating" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "author_handle" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "platform" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "post_url" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "posted_on" date;--> statement-breakpoint
CREATE UNIQUE INDEX "testimonial_project_post_url_unique" ON "testimonial" USING btree ("project_id","post_url");--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_rating_social" CHECK (("testimonial"."rating" is null) = ("testimonial"."source" = 'social'));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_post" CHECK (("testimonial"."source" = 'social') = ("testimonial"."platform" is not null and "testimonial"."post_url" is not null and "testimonial"."posted_on" is not null) and ("testimonial"."source" = 'social' or "testimonial"."author_handle" is null));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_platform" CHECK ("testimonial"."platform" in ('x', 'linkedin', 'reddit', 'bluesky', 'threads', 'producthunt'));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_post_url_length" CHECK (char_length("testimonial"."post_url") <= 500);--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_author_handle_length" CHECK (char_length("testimonial"."author_handle") between 1 and 60);--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_source" CHECK ("testimonial"."source" in ('form', 'manual', 'import', 'response', 'social'));
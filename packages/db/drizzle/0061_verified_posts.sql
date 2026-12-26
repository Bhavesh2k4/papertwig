ALTER TABLE "testimonial" ADD COLUMN "post_version" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "post_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "post_gone" text;--> statement-breakpoint
CREATE INDEX "testimonial_post_checked_idx" ON "testimonial" USING btree ("post_checked_at") WHERE "testimonial"."post_version" is not null;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_post_version" CHECK (("testimonial"."post_version" is null) = ("testimonial"."post_checked_at" is null) and ("testimonial"."post_version" is null or "testimonial"."source" = 'social') and ("testimonial"."post_gone" is null or "testimonial"."post_version" is not null));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_post_version_length" CHECK (char_length("testimonial"."post_version") between 1 and 200);--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_post_gone" CHECK ("testimonial"."post_gone" in ('deleted', 'changed', 'hidden'));
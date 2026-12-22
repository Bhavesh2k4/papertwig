-- Phase 8 slice 2: where a testimonial came from (the form, by hand, by CSV import), and
-- for the last two the user who ticked that they have the person's permission. Existing
-- rows came from the form.
ALTER TABLE "testimonial" ADD COLUMN "source" text DEFAULT 'form' NOT NULL;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "consent_by" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_source" CHECK ("testimonial"."source" in ('form', 'manual', 'import'));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_consent_by" CHECK (("testimonial"."source" = 'form') = ("testimonial"."consent_by" is null));
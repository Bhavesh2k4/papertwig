-- Phase 8 slice 5b: a testimonial can come from a Pitcher Forms response whose Testimonial
-- permission was ticked. Like the collection form's, its consent is the person's own, so
-- it has no consent_by. Existing rows already pass both checks.
ALTER TABLE "testimonial" DROP CONSTRAINT "testimonial_source";--> statement-breakpoint
ALTER TABLE "testimonial" DROP CONSTRAINT "testimonial_consent_by";--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_source" CHECK ("testimonial"."source" in ('form', 'manual', 'import', 'response'));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_consent_by" CHECK (("testimonial"."source" in ('form', 'response')) = ("testimonial"."consent_by" is null));
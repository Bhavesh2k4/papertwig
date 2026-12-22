-- Phase 8 slice 1: testimonials and their collection form. Hand-edited from drizzle-kit's
-- output: forms that had a testimonial path as their slug move to "<slug>-form" (core
-- RESERVED_FORM_SLUGS), or to "<slug>-form-<first 8 of the id>" when that is taken in the
-- project, as 0032 did for the board's paths.
CREATE TABLE "testimonial" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"rating" smallint NOT NULL,
	"text" text NOT NULL,
	"author_name" text NOT NULL,
	"author_role" text,
	"avatar_type" text,
	"avatar_size" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"consent_at" timestamp with time zone NOT NULL,
	"submit_key" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "testimonial_project_submit_key_unique" UNIQUE("project_id","submit_key"),
	CONSTRAINT "testimonial_rating" CHECK ("testimonial"."rating" between 1 and 5),
	CONSTRAINT "testimonial_text_length" CHECK (char_length("testimonial"."text") between 1 and 2000),
	CONSTRAINT "testimonial_author_name_length" CHECK (char_length("testimonial"."author_name") between 1 and 80),
	CONSTRAINT "testimonial_author_role_length" CHECK (char_length("testimonial"."author_role") <= 100),
	CONSTRAINT "testimonial_status" CHECK ("testimonial"."status" in ('pending', 'approved', 'rejected')),
	CONSTRAINT "testimonial_avatar" CHECK (("testimonial"."avatar_type" is null) = ("testimonial"."avatar_size" is null) and ("testimonial"."avatar_type" is null or "testimonial"."avatar_type" in ('image/png', 'image/jpeg', 'image/webp'))),
	CONSTRAINT "testimonial_avatar_size" CHECK ("testimonial"."avatar_size" between 1 and 1048576)
);
--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "testimonials_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "testimonial_workspace_project_idx" ON "testimonial" USING btree ("workspace_id","project_id","created_at");--> statement-breakpoint
UPDATE "form" AS f SET "slug" = CASE
	WHEN EXISTS (SELECT 1 FROM "form" o WHERE o."project_id" = f."project_id" AND o."slug" = f."slug" || '-form')
	THEN f."slug" || '-form-' || left(f."id"::text, 8)
	ELSE f."slug" || '-form'
END
WHERE f."slug" IN ('testimonial', 'testimonials');

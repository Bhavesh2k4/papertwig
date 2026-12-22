-- Phase 8 slice 7: testimonial walls, each showing a chosen set of a project's approved
-- testimonials in public (hosted and embedded). A new table: no existing row changes.
CREATE TABLE "testimonial_wall" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"layout" text NOT NULL,
	"pick" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"min_rating" smallint,
	"picked" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"theme" text DEFAULT 'plain' NOT NULL,
	"sites" text[] DEFAULT '{}'::text[] NOT NULL,
	"snapshot_queued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "testimonial_wall_project_slug_unique" UNIQUE("project_id","slug"),
	CONSTRAINT "testimonial_wall_name_length" CHECK (char_length("testimonial_wall"."name") between 1 and 60),
	CONSTRAINT "testimonial_wall_slug" CHECK (char_length("testimonial_wall"."slug") <= 40 and "testimonial_wall"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "testimonial_wall_layout" CHECK ("testimonial_wall"."layout" in ('masonry', 'carousel', 'single')),
	CONSTRAINT "testimonial_wall_pick" CHECK ("testimonial_wall"."pick" in ('all', 'filter', 'hand')),
	CONSTRAINT "testimonial_wall_theme" CHECK ("testimonial_wall"."theme" in ('plain', 'midnight', 'forest', 'sand', 'lilac')),
	CONSTRAINT "testimonial_wall_min_rating" CHECK ("testimonial_wall"."min_rating" between 1 and 5),
	CONSTRAINT "testimonial_wall_tags" CHECK (cardinality("testimonial_wall"."tags") <= 10),
	CONSTRAINT "testimonial_wall_picked" CHECK (cardinality("testimonial_wall"."picked") <= 100),
	CONSTRAINT "testimonial_wall_sites" CHECK (cardinality("testimonial_wall"."sites") <= 20)
);
--> statement-breakpoint
ALTER TABLE "testimonial_wall" ADD CONSTRAINT "testimonial_wall_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonial_wall" ADD CONSTRAINT "testimonial_wall_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "testimonial_wall_workspace_project_idx" ON "testimonial_wall" USING btree ("workspace_id","project_id");
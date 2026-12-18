-- Phase 7 slice 1a: the feedback board. Hand-edited from drizzle-kit's output: the idea's
-- category and author keys clear only their own column when the category or voter goes
-- (drizzle-kit writes SET NULL for every column, workspace_id included), and forms that had
-- a board's path as their slug move to "<slug>-form" (core RESERVED_FORM_SLUGS), or to
-- "<slug>-form-<first 8 of the id>" when that is taken in the project.
CREATE TABLE "board" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"allow_new_ideas" boolean DEFAULT true NOT NULL,
	"snapshot_queued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_project_unique" UNIQUE("project_id"),
	CONSTRAINT "board_workspace_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "idea" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"board_id" uuid NOT NULL,
	"category_id" uuid,
	"author_voter_id" uuid,
	"title" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_status" CHECK ("idea"."status" in ('pending', 'open', 'planned', 'in_progress', 'shipped', 'declined'))
);
--> statement-breakpoint
CREATE TABLE "idea_category" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"board_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "idea_category_workspace_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "voter" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"email_normalised" text NOT NULL,
	"email_canonical" text NOT NULL,
	"name" text,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voter_project_email_unique" UNIQUE("project_id","email_canonical"),
	CONSTRAINT "voter_workspace_id_unique" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_board_fk" FOREIGN KEY ("workspace_id","board_id") REFERENCES "public"."board"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_category_fk" FOREIGN KEY ("workspace_id","category_id") REFERENCES "public"."idea_category"("workspace_id","id") ON DELETE SET NULL ("category_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_author_fk" FOREIGN KEY ("workspace_id","author_voter_id") REFERENCES "public"."voter"("workspace_id","id") ON DELETE SET NULL ("author_voter_id") ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_category" ADD CONSTRAINT "idea_category_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_category" ADD CONSTRAINT "idea_category_board_fk" FOREIGN KEY ("workspace_id","board_id") REFERENCES "public"."board"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voter" ADD CONSTRAINT "voter_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voter" ADD CONSTRAINT "voter_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idea_board_status_idx" ON "idea" USING btree ("workspace_id","board_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idea_category_board_name_unique" ON "idea_category" USING btree ("board_id",lower("name"));--> statement-breakpoint
UPDATE "form" AS f SET "slug" = CASE
	WHEN EXISTS (SELECT 1 FROM "form" o WHERE o."project_id" = f."project_id" AND o."slug" = f."slug" || '-form')
	THEN f."slug" || '-form-' || left(f."id"::text, 8)
	ELSE f."slug" || '-form'
END
WHERE f."slug" IN ('feedback', 'roadmap', 'changelog');

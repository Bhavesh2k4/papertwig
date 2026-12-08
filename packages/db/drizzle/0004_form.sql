ALTER TABLE "project" ADD CONSTRAINT "project_workspace_id_unique" UNIQUE("workspace_id","id");--> statement-breakpoint
CREATE TABLE "form" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text DEFAULT 'form' NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"draft_schema" jsonb NOT NULL,
	"draft_revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_project_slug_unique" UNIQUE("project_id","slug"),
	CONSTRAINT "form_kind" CHECK ("form"."kind" in ('form', 'waitlist')),
	CONSTRAINT "form_status" CHECK ("form"."status" in ('draft')),
	CONSTRAINT "form_name_length" CHECK (char_length("form"."name") between 1 and 60),
	CONSTRAINT "form_slug_format" CHECK ("form"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("form"."slug") between 1 and 60),
	CONSTRAINT "form_draft_object" CHECK (jsonb_typeof("form"."draft_schema") = 'object'),
	CONSTRAINT "form_draft_revision" CHECK ("form"."draft_revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_workspace_created_idx" ON "form" USING btree ("workspace_id","created_at");
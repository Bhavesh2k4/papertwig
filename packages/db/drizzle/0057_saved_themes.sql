CREATE TABLE "form_theme" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"name" text NOT NULL,
	"look" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_theme_name_length" CHECK (char_length("form_theme"."name") between 1 and 40),
	CONSTRAINT "form_theme_look_object" CHECK (jsonb_typeof("form_theme"."look") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form_theme" ADD CONSTRAINT "form_theme_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_theme_workspace_created_idx" ON "form_theme" USING btree ("workspace_id","created_at");
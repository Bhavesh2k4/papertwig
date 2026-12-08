CREATE TABLE "form_version" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"form_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"schema" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "form_version_number_unique" UNIQUE("form_id","number"),
	CONSTRAINT "form_version_workspace_form_id_unique" UNIQUE("workspace_id","form_id","id"),
	CONSTRAINT "form_version_number" CHECK ("form_version"."number" >= 1),
	CONSTRAINT "form_version_schema_object" CHECK (jsonb_typeof("form_version"."schema") = 'object')
);
--> statement-breakpoint
ALTER TABLE "form" DROP CONSTRAINT "form_status";--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_workspace_id_unique" UNIQUE("workspace_id","id");--> statement-breakpoint
ALTER TABLE "form" ADD COLUMN "published_version_id" uuid;--> statement-breakpoint
ALTER TABLE "form_version" ADD CONSTRAINT "form_version_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_version" ADD CONSTRAINT "form_version_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_version_workspace_form_idx" ON "form_version" USING btree ("workspace_id","form_id");--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_published_version_fk" FOREIGN KEY ("workspace_id","id","published_version_id") REFERENCES "public"."form_version"("workspace_id","form_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_status_published" CHECK (("form"."status" = 'published') = ("form"."published_version_id" is not null));--> statement-breakpoint
ALTER TABLE "form" ADD CONSTRAINT "form_status" CHECK ("form"."status" in ('draft', 'published'));--> statement-breakpoint
-- Published versions never change (Phase 3 slice 5): responses point at the version they
-- answered. Written by hand; drizzle-kit does not generate triggers. Deletes still cascade
-- from the form.
CREATE FUNCTION "form_version_refuse_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'form_version rows cannot be changed' USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "form_version_immutable" BEFORE UPDATE ON "form_version"
  FOR EACH ROW EXECUTE FUNCTION "form_version_refuse_update"();

CREATE TABLE "upload" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"form_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"question_id" text,
	"name" text NOT NULL,
	"size" integer NOT NULL,
	"content_type" text NOT NULL,
	"submission_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "upload_purpose" CHECK ("upload"."purpose" in ('answer', 'picture')),
	CONSTRAINT "upload_question" CHECK (("upload"."purpose" = 'answer') = ("upload"."question_id" is not null) and ("upload"."purpose" = 'answer' or "upload"."submission_id" is null)),
	CONSTRAINT "upload_size" CHECK ("upload"."size" > 0),
	CONSTRAINT "upload_name_length" CHECK (char_length("upload"."name") between 1 and 120),
	CONSTRAINT "upload_content_type" CHECK (char_length("upload"."content_type") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "upload_workspace_form_idx" ON "upload" USING btree ("workspace_id","form_id");--> statement-breakpoint
CREATE INDEX "upload_unattached_idx" ON "upload" USING btree ("created_at") WHERE "upload"."purpose" = 'answer' and "upload"."submission_id" is null;
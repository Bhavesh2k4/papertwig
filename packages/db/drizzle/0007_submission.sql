CREATE TABLE "submission" (
	"id" uuid NOT NULL,
	"workspace_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"form_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"hidden" jsonb NOT NULL,
	"email" text,
	"status" text NOT NULL,
	CONSTRAINT "submission_pk" PRIMARY KEY("workspace_id","created_at","id"),
	CONSTRAINT "submission_status" CHECK ("submission"."status" in ('accepted', 'over_quota', 'spam')),
	CONSTRAINT "submission_answers_object" CHECK (jsonb_typeof("submission"."answers") = 'object'),
	CONSTRAINT "submission_hidden_object" CHECK (jsonb_typeof("submission"."hidden") = 'object'),
	CONSTRAINT "submission_email_length" CHECK (char_length("submission"."email") between 3 and 254)
);
--> statement-breakpoint
CREATE TABLE "submission_key" (
	"workspace_id" text NOT NULL,
	"form_id" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"submission_created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "submission_key_pk" PRIMARY KEY("form_id","idempotency_key")
);
--> statement-breakpoint
ALTER TABLE "upload" ADD COLUMN "submission_created_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission" ADD CONSTRAINT "submission_version_fk" FOREIGN KEY ("workspace_id","form_id","version_id") REFERENCES "public"."form_version"("workspace_id","form_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_key" ADD CONSTRAINT "submission_key_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submission_key" ADD CONSTRAINT "submission_key_submission_fk" FOREIGN KEY ("workspace_id","submission_created_at","submission_id") REFERENCES "public"."submission"("workspace_id","created_at","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "submission_workspace_form_created_idx" ON "submission" USING btree ("workspace_id","form_id","created_at");--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_submission_fk" FOREIGN KEY ("workspace_id","submission_created_at","submission_id") REFERENCES "public"."submission"("workspace_id","created_at","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upload" ADD CONSTRAINT "upload_submission_pair" CHECK (("upload"."submission_id" is null) = ("upload"."submission_created_at" is null));
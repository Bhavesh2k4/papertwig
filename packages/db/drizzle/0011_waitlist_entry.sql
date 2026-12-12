CREATE TABLE "waitlist_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"form_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"submission_created_at" timestamp with time zone NOT NULL,
	"email_normalised" text NOT NULL,
	"verified_at" timestamp with time zone,
	"verify_token_hash" text,
	"verify_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_entry_form_email_unique" UNIQUE("form_id","email_normalised"),
	CONSTRAINT "waitlist_entry_token_unique" UNIQUE("verify_token_hash"),
	CONSTRAINT "waitlist_entry_email" CHECK (char_length("waitlist_entry"."email_normalised") between 3 and 254 and "waitlist_entry"."email_normalised" = lower(btrim("waitlist_entry"."email_normalised"))),
	CONSTRAINT "waitlist_entry_token_hash" CHECK ("waitlist_entry"."verify_token_hash" is null or "waitlist_entry"."verify_token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "waitlist_entry_verified_clears_token" CHECK ("waitlist_entry"."verified_at" is null or "waitlist_entry"."verify_token_hash" is null)
);
--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_submission_fk" FOREIGN KEY ("workspace_id","submission_created_at","submission_id") REFERENCES "public"."submission"("workspace_id","created_at","id") ON DELETE cascade ON UPDATE no action;
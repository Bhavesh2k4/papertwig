CREATE TABLE "email_code" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"form_id" uuid NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"tries" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "email_code_tries" CHECK ("email_code"."tries" between 0 and 5)
);
--> statement-breakpoint
ALTER TABLE "email_code" ADD CONSTRAINT "email_code_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_code" ADD CONSTRAINT "email_code_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_code_address_idx" ON "email_code" USING btree ("workspace_id","email","sent_at");--> statement-breakpoint
CREATE INDEX "email_code_form_idx" ON "email_code" USING btree ("workspace_id","form_id","sent_at");--> statement-breakpoint
CREATE INDEX "email_code_sent_idx" ON "email_code" USING btree ("sent_at");
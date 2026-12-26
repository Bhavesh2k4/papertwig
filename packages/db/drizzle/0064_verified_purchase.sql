CREATE TABLE "payment_connection" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"secret" jsonb NOT NULL,
	"key_end" text NOT NULL,
	"refused_at" timestamp with time zone,
	"retry_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_connection_project_unique" UNIQUE("project_id"),
	CONSTRAINT "payment_connection_provider" CHECK ("payment_connection"."provider" in ('stripe')),
	CONSTRAINT "payment_connection_key_end" CHECK (char_length("payment_connection"."key_end") = 4)
);
--> statement-breakpoint
ALTER TABLE "email_code" ALTER COLUMN "form_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "email_code" ADD COLUMN "project_id" uuid;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "author_email" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "purchase" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "purchase_id" text;--> statement-breakpoint
ALTER TABLE "testimonial" ADD COLUMN "purchase_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_connection" ADD CONSTRAINT "payment_connection_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_connection" ADD CONSTRAINT "payment_connection_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_connection_workspace_idx" ON "payment_connection" USING btree ("workspace_id","project_id");--> statement-breakpoint
ALTER TABLE "email_code" ADD CONSTRAINT "email_code_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_code_project_idx" ON "email_code" USING btree ("workspace_id","project_id","sent_at");--> statement-breakpoint
CREATE INDEX "testimonial_purchase_checked_idx" ON "testimonial" USING btree ("purchase_checked_at") WHERE "testimonial"."author_email" is not null;--> statement-breakpoint
ALTER TABLE "email_code" ADD CONSTRAINT "email_code_place" CHECK (("email_code"."form_id" is null) <> ("email_code"."project_id" is null));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_author_email" CHECK ("testimonial"."author_email" is null or ("testimonial"."source" = 'form' and "testimonial"."author_email" = lower("testimonial"."author_email") and char_length("testimonial"."author_email") between 3 and 320));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_purchase" CHECK ("testimonial"."purchase" is null or ("testimonial"."author_email" is not null and "testimonial"."purchase_checked_at" is not null and "testimonial"."purchase" in ('paid', 'refunded', 'none')));--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_purchase_id" CHECK (("testimonial"."purchase" is not null and "testimonial"."purchase" <> 'none') = ("testimonial"."purchase_id" is not null) and ("testimonial"."purchase_id" is null or char_length("testimonial"."purchase_id") between 1 and 255));
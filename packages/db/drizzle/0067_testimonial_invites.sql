CREATE TABLE "testimonial_invite" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"email" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"queued_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"reminded_at" timestamp with time zone,
	"replied_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	CONSTRAINT "testimonial_invite_project_email_unique" UNIQUE("project_id","email"),
	CONSTRAINT "testimonial_invite_email" CHECK ("testimonial_invite"."email" = lower("testimonial_invite"."email")),
	CONSTRAINT "testimonial_invite_message" CHECK (char_length("testimonial_invite"."message") between 1 and 1000),
	CONSTRAINT "testimonial_invite_reminded" CHECK ("testimonial_invite"."reminded_at" is null or "testimonial_invite"."sent_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "testimonial_invite" ADD CONSTRAINT "testimonial_invite_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "testimonial_invite" ADD CONSTRAINT "testimonial_invite_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "testimonial_invite_workspace_idx" ON "testimonial_invite" USING btree ("workspace_id","project_id","id");--> statement-breakpoint
CREATE INDEX "testimonial_invite_due_idx" ON "testimonial_invite" USING btree ("created_at") WHERE "testimonial_invite"."reminded_at" is null and "testimonial_invite"."replied_at" is null and "testimonial_invite"."unsubscribed_at" is null and "testimonial_invite"."failed_at" is null;
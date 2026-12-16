CREATE TABLE "custom_domain" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"hostname" text NOT NULL,
	"token" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_id" text,
	"detail" text,
	"checked_at" timestamp with time zone,
	"connected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_domain_project_unique" UNIQUE("project_id"),
	CONSTRAINT "custom_domain_workspace_hostname_unique" UNIQUE("workspace_id","hostname"),
	CONSTRAINT "custom_domain_status" CHECK ("custom_domain"."status" in ('pending', 'connecting', 'active', 'paused')),
	CONSTRAINT "custom_domain_hostname_format" CHECK ("custom_domain"."hostname" = lower("custom_domain"."hostname") and char_length("custom_domain"."hostname") between 5 and 253),
	CONSTRAINT "custom_domain_detail_length" CHECK (char_length("custom_domain"."detail") <= 200)
);
--> statement-breakpoint
ALTER TABLE "custom_domain" ADD CONSTRAINT "custom_domain_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_domain" ADD CONSTRAINT "custom_domain_project_fk" FOREIGN KEY ("workspace_id","project_id") REFERENCES "public"."project"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "custom_domain_hostname_proven_idx" ON "custom_domain" USING btree ("hostname") WHERE "custom_domain"."status" <> 'pending';--> statement-breakpoint
CREATE INDEX "custom_domain_workspace_created_idx" ON "custom_domain" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "custom_domain_status_checked_idx" ON "custom_domain" USING btree ("status","checked_at");
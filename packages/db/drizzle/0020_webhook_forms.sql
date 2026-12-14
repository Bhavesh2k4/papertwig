CREATE TABLE "webhook_endpoint_form" (
	"workspace_id" text NOT NULL,
	"endpoint_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	CONSTRAINT "webhook_endpoint_form_pk" PRIMARY KEY("endpoint_id","form_id")
);
--> statement-breakpoint
ALTER TABLE "webhook_endpoint" ADD COLUMN "all_forms" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_endpoint_form" ADD CONSTRAINT "webhook_endpoint_form_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_endpoint_form" ADD CONSTRAINT "webhook_endpoint_form_endpoint_fk" FOREIGN KEY ("workspace_id","endpoint_id") REFERENCES "public"."webhook_endpoint"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "webhook_endpoint_form" ADD CONSTRAINT "webhook_endpoint_form_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhook_endpoint_form_workspace_form_idx" ON "webhook_endpoint_form" USING btree ("workspace_id","form_id");
CREATE TABLE "usage_counter" (
	"workspace_id" text NOT NULL,
	"metric" text NOT NULL,
	"period" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_counter_workspace_id_metric_period_pk" PRIMARY KEY("workspace_id","metric","period"),
	CONSTRAINT "usage_counter_metric" CHECK ("usage_counter"."metric" in ('responses', 'views', 'emails')),
	CONSTRAINT "usage_counter_period" CHECK ("usage_counter"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "usage_counter_count" CHECK ("usage_counter"."count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "usage_counter" ADD CONSTRAINT "usage_counter_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
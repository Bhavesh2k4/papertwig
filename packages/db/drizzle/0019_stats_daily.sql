CREATE TABLE "stats_daily" (
	"workspace_id" text NOT NULL,
	"resource_type" text NOT NULL,
	"resource_id" uuid NOT NULL,
	"day" date NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"starts" integer DEFAULT 0 NOT NULL,
	"completions" integer DEFAULT 0 NOT NULL,
	"questions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stats_daily_resource_day" UNIQUE("workspace_id","resource_type","resource_id","day"),
	CONSTRAINT "stats_daily_resource_type" CHECK ("stats_daily"."resource_type" in ('form')),
	CONSTRAINT "stats_daily_counts" CHECK ("stats_daily"."views" >= 0 and "stats_daily"."starts" >= 0 and "stats_daily"."completions" >= 0),
	CONSTRAINT "stats_daily_questions" CHECK (jsonb_typeof("stats_daily"."questions") = 'object')
);
--> statement-breakpoint
ALTER TABLE "stats_daily" ADD CONSTRAINT "stats_daily_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;
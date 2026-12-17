CREATE TABLE "account_usage" (
	"user_id" text NOT NULL,
	"metric" text NOT NULL,
	"period" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_usage_user_id_metric_period_pk" PRIMARY KEY("user_id","metric","period"),
	CONSTRAINT "account_usage_metric" CHECK ("account_usage"."metric" in ('responses', 'emails')),
	CONSTRAINT "account_usage_period" CHECK ("account_usage"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "account_usage_count" CHECK ("account_usage"."count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "account_usage" ADD CONSTRAINT "account_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Every workspace has had one owner and every person one workspace, so each account's months
-- start as its workspace's (Phase 6b slice 1).
INSERT INTO "account_usage" ("user_id", "metric", "period", "count", "updated_at")
SELECT "member"."user_id", "usage_counter"."metric", "usage_counter"."period", sum("usage_counter"."count"), now()
FROM "usage_counter"
JOIN "member" ON "member"."organization_id" = "usage_counter"."workspace_id" AND "member"."role" = 'owner'
WHERE "usage_counter"."metric" IN ('responses', 'emails')
GROUP BY 1, 2, 3
ON CONFLICT DO NOTHING;

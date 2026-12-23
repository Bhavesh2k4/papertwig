CREATE TABLE "mcp_call_daily" (
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "mcp_call_daily_user_id_day_pk" PRIMARY KEY("user_id","day"),
	CONSTRAINT "mcp_call_daily_count" CHECK ("mcp_call_daily"."count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "mcp_call_daily" ADD CONSTRAINT "mcp_call_daily_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
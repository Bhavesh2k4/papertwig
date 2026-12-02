CREATE TABLE "spike_ping" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "spike_ping_workspace_created_idx" ON "spike_ping" USING btree ("workspace_id","created_at");
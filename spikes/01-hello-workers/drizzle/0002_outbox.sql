CREATE TABLE "outbox" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text,
	"topic" text NOT NULL,
	"payload" jsonb,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error_code" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbox_workspace_required" CHECK ("outbox"."workspace_id" is not null or "outbox"."topic" like 'auth.%')
);
--> statement-breakpoint
CREATE TABLE "spike_effect" (
	"outbox_id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "outbox_unprocessed_created_idx" ON "outbox" USING btree ("created_at") WHERE "outbox"."processed_at" is null;
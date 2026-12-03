CREATE TABLE "spike_submission" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"answers" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "spike_submission" ADD CONSTRAINT "spike_submission_project_id_spike_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."spike_project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "spike_submission_workspace_created_idx" ON "spike_submission" USING btree ("workspace_id","created_at");
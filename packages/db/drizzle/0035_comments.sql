CREATE TABLE "comment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"idea_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"body" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"hidden_at" timestamp with time zone,
	"report_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "idea" ADD COLUMN "comments_due" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_idea_fk" FOREIGN KEY ("workspace_id","idea_id") REFERENCES "public"."idea"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "comment_voter_fk" FOREIGN KEY ("workspace_id","voter_id") REFERENCES "public"."voter"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comment_idea_idx" ON "comment" USING btree ("workspace_id","idea_id","created_at");--> statement-breakpoint
CREATE INDEX "comment_voter_idx" ON "comment" USING btree ("workspace_id","voter_id");--> statement-breakpoint
CREATE INDEX "comment_pending_idx" ON "comment" USING btree ("created_at") WHERE "comment"."confirmed_at" is null;
CREATE TABLE "vote" (
	"workspace_id" text NOT NULL,
	"idea_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vote_pkey" PRIMARY KEY("idea_id","voter_id")
);
--> statement-breakpoint
ALTER TABLE "voter" ADD COLUMN "token_hash" text;--> statement-breakpoint
ALTER TABLE "voter" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vote" ADD CONSTRAINT "vote_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Hand-moved: the unique key must exist before vote_idea_fk references it.
ALTER TABLE "idea" ADD CONSTRAINT "idea_workspace_id_unique" UNIQUE("workspace_id","id");--> statement-breakpoint
ALTER TABLE "vote" ADD CONSTRAINT "vote_idea_fk" FOREIGN KEY ("workspace_id","idea_id") REFERENCES "public"."idea"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote" ADD CONSTRAINT "vote_voter_fk" FOREIGN KEY ("workspace_id","voter_id") REFERENCES "public"."voter"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vote_voter_idx" ON "vote" USING btree ("workspace_id","voter_id");--> statement-breakpoint
CREATE INDEX "vote_pending_idx" ON "vote" USING btree ("created_at") WHERE "vote"."confirmed_at" is null;--> statement-breakpoint
CREATE INDEX "voter_unconfirmed_idx" ON "voter" USING btree ("created_at") WHERE "voter"."confirmed_at" is null;--> statement-breakpoint
ALTER TABLE "voter" ADD CONSTRAINT "voter_token_unique" UNIQUE("token_hash");
ALTER TABLE "changelog_post" ADD CONSTRAINT "changelog_post_workspace_id_unique" UNIQUE("workspace_id","id");--> statement-breakpoint
CREATE TABLE "changelog_notice" (
	"workspace_id" text NOT NULL,
	"post_id" uuid NOT NULL,
	"voter_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "changelog_notice_pkey" PRIMARY KEY("post_id","voter_id")
);
--> statement-breakpoint
CREATE TABLE "changelog_post_idea" (
	"workspace_id" text NOT NULL,
	"post_id" uuid NOT NULL,
	"idea_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "changelog_post_idea_pkey" PRIMARY KEY("post_id","idea_id")
);
--> statement-breakpoint
ALTER TABLE "changelog_post" ADD COLUMN "notify_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "changelog_post" ADD COLUMN "notice_stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "voter" ADD COLUMN "unsubscribed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "changelog_notice" ADD CONSTRAINT "changelog_notice_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_notice" ADD CONSTRAINT "changelog_notice_post_fk" FOREIGN KEY ("workspace_id","post_id") REFERENCES "public"."changelog_post"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_notice" ADD CONSTRAINT "changelog_notice_voter_fk" FOREIGN KEY ("workspace_id","voter_id") REFERENCES "public"."voter"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_post_idea" ADD CONSTRAINT "changelog_post_idea_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_post_idea" ADD CONSTRAINT "changelog_post_idea_post_fk" FOREIGN KEY ("workspace_id","post_id") REFERENCES "public"."changelog_post"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_post_idea" ADD CONSTRAINT "changelog_post_idea_idea_fk" FOREIGN KEY ("workspace_id","idea_id") REFERENCES "public"."idea"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "changelog_notice_voter_idx" ON "changelog_notice" USING btree ("workspace_id","voter_id");--> statement-breakpoint
CREATE INDEX "changelog_post_idea_idea_idx" ON "changelog_post_idea" USING btree ("workspace_id","idea_id");
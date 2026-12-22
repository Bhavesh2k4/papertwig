CREATE TABLE "changelog_post" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"board_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"body_md" text DEFAULT '' NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "changelog_post_slug_unique" UNIQUE("board_id","slug"),
	CONSTRAINT "changelog_post_published" CHECK ("changelog_post"."status" = 'draft' or "changelog_post"."published_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "changelog_due" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "changelog_post" ADD CONSTRAINT "changelog_post_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "changelog_post" ADD CONSTRAINT "changelog_post_board_fk" FOREIGN KEY ("workspace_id","board_id") REFERENCES "public"."board"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "changelog_post_board_idx" ON "changelog_post" USING btree ("workspace_id","board_id","status","published_at");
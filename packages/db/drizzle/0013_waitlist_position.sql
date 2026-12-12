-- Phase 4 slice 4: positions. Hand-ordered from drizzle-kit's output: the waitlist table,
-- the entry columns, a backfill for entries made before this (local and preview only: a
-- waitlist row per form with entries, join_seq in joining order, and a pending
-- recalculation), then the keys, and a trigger drizzle-kit cannot write: deleting
-- confirmed entries (also by cascade, from a response or form) marks their waitlist's
-- positions as changed.
CREATE TABLE "waitlist" (
	"form_id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" text NOT NULL,
	"next_seq" integer DEFAULT 0 NOT NULL,
	"referral_boost" integer DEFAULT 5 NOT NULL,
	"positions_version" integer DEFAULT 0 NOT NULL,
	"positions_queued_version" integer DEFAULT 0 NOT NULL,
	"positions_queued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_workspace_form_unique" UNIQUE("workspace_id","form_id"),
	CONSTRAINT "waitlist_next_seq" CHECK ("waitlist"."next_seq" >= 0),
	CONSTRAINT "waitlist_referral_boost" CHECK ("waitlist"."referral_boost" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "waitlist" ADD CONSTRAINT "waitlist_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist" ADD CONSTRAINT "waitlist_form_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."form"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "waitlist_positions_due_idx" ON "waitlist" USING btree ("form_id") WHERE "waitlist"."positions_version" <> "waitlist"."positions_queued_version";--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "join_seq" integer;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "position" integer;--> statement-breakpoint
UPDATE "waitlist_entry" SET "join_seq" = ranked."seq"
FROM (
	SELECT "id", row_number() OVER (PARTITION BY "form_id" ORDER BY "created_at", "id") AS "seq"
	FROM "waitlist_entry"
) ranked
WHERE "waitlist_entry"."id" = ranked."id";--> statement-breakpoint
INSERT INTO "waitlist" ("form_id", "workspace_id", "next_seq", "positions_version")
SELECT "form_id", "workspace_id", max("join_seq"), 1
FROM "waitlist_entry"
GROUP BY "form_id", "workspace_id";--> statement-breakpoint
ALTER TABLE "waitlist_entry" ALTER COLUMN "join_seq" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_waitlist_fk" FOREIGN KEY ("workspace_id","form_id") REFERENCES "public"."waitlist"("workspace_id","form_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_form_join_seq_unique" UNIQUE("form_id","join_seq");--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_join_seq" CHECK ("waitlist_entry"."join_seq" > 0);--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_position" CHECK ("waitlist_entry"."position" is null or ("waitlist_entry"."position" > 0 and "waitlist_entry"."verified_at" is not null));--> statement-breakpoint
CREATE FUNCTION "waitlist_entry_deleted"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	UPDATE "waitlist"
	SET "positions_version" = "positions_version" + 1, "updated_at" = now()
	WHERE "form_id" IN (SELECT DISTINCT "form_id" FROM "gone" WHERE "verified_at" IS NOT NULL);
	RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "waitlist_entry_positions_on_delete" AFTER DELETE ON "waitlist_entry"
	REFERENCING OLD TABLE AS "gone" FOR EACH STATEMENT EXECUTE FUNCTION "waitlist_entry_deleted"();

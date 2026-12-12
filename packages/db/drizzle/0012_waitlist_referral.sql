-- Phase 4 slice 3: referrals. Hand-ordered from drizzle-kit's output: the columns, a
-- backfill for entries made before this (local and preview only; same rules as core
-- newRefCode and canonicalEmail), then the keys. The referrer key clears only
-- "referred_by" when a referrer goes (drizzle-kit writes SET NULL for every column).
ALTER TABLE "waitlist_entry" ADD COLUMN "ref_code" text;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "referred_by" uuid;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "email_canonical" text;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD COLUMN "referral_counted_at" timestamp with time zone;--> statement-breakpoint
UPDATE "waitlist_entry" SET
	"ref_code" = (
		SELECT string_agg(substr('0123456789abcdefghjkmnpqrstvwxyz', 1 + floor(random() * 32)::int, 1), '')
		FROM generate_series(1, 10) WHERE "waitlist_entry"."id" IS NOT NULL
	),
	"email_canonical" = (
		SELECT CASE
			WHEN d IN ('gmail.com', 'googlemail.com') THEN coalesce(nullif(replace(l, '.', ''), ''), l) || '@gmail.com'
			ELSE l || '@' || d
		END
		FROM (
			SELECT d, CASE WHEN position('+' IN raw) > 1 THEN left(raw, position('+' IN raw) - 1) ELSE raw END AS l
			FROM (
				SELECT regexp_replace("waitlist_entry"."email_normalised", '@[^@]*$', '') AS raw,
					substring("waitlist_entry"."email_normalised" FROM '@([^@]*)$') AS d
			) parts
		) cut
	);--> statement-breakpoint
ALTER TABLE "waitlist_entry" ALTER COLUMN "ref_code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ALTER COLUMN "email_canonical" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_ref_code_unique" UNIQUE("ref_code");--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_workspace_form_id_unique" UNIQUE("workspace_id","form_id","id");--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_referrer_fk" FOREIGN KEY ("workspace_id","form_id","referred_by") REFERENCES "public"."waitlist_entry"("workspace_id","form_id","id") ON DELETE SET NULL ("referred_by") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "waitlist_entry_workspace_form_referrer_idx" ON "waitlist_entry" USING btree ("workspace_id","form_id","referred_by");--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_entry_counted_unique" ON "waitlist_entry" USING btree ("form_id","email_canonical") WHERE "waitlist_entry"."referral_counted_at" is not null;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_ref_code" CHECK ("waitlist_entry"."ref_code" ~ '^[0-9a-hjkmnp-tv-z]{10}$');--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_not_own_referrer" CHECK ("waitlist_entry"."referred_by" <> "waitlist_entry"."id");--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_counted_verified" CHECK ("waitlist_entry"."referral_counted_at" is null or "waitlist_entry"."verified_at" is not null);

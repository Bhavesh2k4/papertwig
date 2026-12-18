-- Edited by hand: idea_merged_into_fk clears only merged_into_id when its idea is deleted
-- (drizzle-kit writes SET NULL for every column, workspace_id included).
ALTER TABLE "idea" ADD COLUMN "merged_into_id" uuid;--> statement-breakpoint
ALTER TABLE "idea" ADD COLUMN "official_reply" text;--> statement-breakpoint
ALTER TABLE "idea" ADD COLUMN "replied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_merged_into_fk" FOREIGN KEY ("workspace_id","merged_into_id") REFERENCES "public"."idea"("workspace_id","id") ON DELETE SET NULL ("merged_into_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idea_merged_into_idx" ON "idea" USING btree ("workspace_id","merged_into_id") WHERE "idea"."merged_into_id" is not null;--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_merged_declined" CHECK ("idea"."merged_into_id" is null or "idea"."status" = 'declined');--> statement-breakpoint
ALTER TABLE "idea" ADD CONSTRAINT "idea_reply" CHECK (("idea"."official_reply" is null) = ("idea"."replied_at" is null));
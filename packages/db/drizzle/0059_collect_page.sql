ALTER TABLE "project" ADD COLUMN "collect_page" jsonb;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "collect_logo" jsonb;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_collect_page_object" CHECK (jsonb_typeof("project"."collect_page") = 'object');--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_collect_logo_object" CHECK (jsonb_typeof("project"."collect_logo") = 'object');
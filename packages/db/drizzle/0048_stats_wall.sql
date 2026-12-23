-- Phase 8 exit gate: stats_daily also keeps testimonial walls' daily views (resource type
-- wall). Existing rows are all forms, so they pass the new check.
ALTER TABLE "stats_daily" DROP CONSTRAINT "stats_daily_resource_type";--> statement-breakpoint
ALTER TABLE "stats_daily" ADD CONSTRAINT "stats_daily_resource_type" CHECK ("stats_daily"."resource_type" in ('form', 'wall'));
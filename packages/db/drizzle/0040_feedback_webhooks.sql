ALTER TABLE "webhook_delivery" ALTER COLUMN "submission_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ALTER COLUMN "submission_created_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD COLUMN "subject_id" uuid;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD COLUMN "subject_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD COLUMN "detail" jsonb;--> statement-breakpoint
ALTER TABLE "webhook_endpoint" ADD COLUMN "events" text[] DEFAULT array['form.response.created']::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD CONSTRAINT "webhook_delivery_subject_once" UNIQUE("endpoint_id","event","subject_id","subject_at");--> statement-breakpoint
ALTER TABLE "webhook_delivery" ADD CONSTRAINT "webhook_delivery_subject" CHECK (case when "webhook_delivery"."event" = 'form.response.created'
        then "webhook_delivery"."submission_id" is not null and "webhook_delivery"."submission_created_at" is not null
          and "webhook_delivery"."subject_id" is null and "webhook_delivery"."subject_at" is null
        else "webhook_delivery"."submission_id" is null and "webhook_delivery"."submission_created_at" is null
          and "webhook_delivery"."subject_id" is not null and "webhook_delivery"."subject_at" is not null end);--> statement-breakpoint
ALTER TABLE "webhook_endpoint" ADD CONSTRAINT "webhook_endpoint_events" CHECK (cardinality("webhook_endpoint"."events") >= 1 and "webhook_endpoint"."events" <@ array['form.response.created', 'feedback.idea.created', 'feedback.idea.status_changed', 'feedback.comment.created', 'feedback.post.published']::text[]);
ALTER TABLE "board" ADD COLUMN "page" jsonb;--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_page_object" CHECK (jsonb_typeof("board"."page") = 'object');
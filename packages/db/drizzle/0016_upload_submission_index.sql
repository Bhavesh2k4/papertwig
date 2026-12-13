-- Phase 5 slice 3: the responses export finds a batch's files by response. Not unique;
-- the code before this deploy does not need it.
CREATE INDEX "upload_workspace_submission_idx" ON "upload" USING btree ("workspace_id","submission_id") WHERE "upload"."submission_id" is not null;

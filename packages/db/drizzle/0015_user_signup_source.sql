-- Phase 5 slice 2: where a new account came from ("badge"), set once by /sign-in/welcome.
-- Nullable, so the code running before this deploy is unaffected.
ALTER TABLE "user" ADD COLUMN "signup_source" text;

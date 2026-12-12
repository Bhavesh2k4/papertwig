-- Phase 4 slice 5: the confirmation link stays after confirming, as the person's status
-- link. Entries confirmed before this have no token left, so they have no status link.
ALTER TABLE "waitlist_entry" DROP CONSTRAINT "waitlist_entry_verified_clears_token";

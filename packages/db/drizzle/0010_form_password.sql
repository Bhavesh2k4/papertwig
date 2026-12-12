-- Builder refresh (DECISIONS 2026-12-12): a form's password as a PBKDF2 hash; null when it has none.
ALTER TABLE "form" ADD COLUMN "password_hash" text;

-- Optional token expiry, chosen at creation. NULL: the token never expires.
-- The runtime role already holds table-level SELECT and INSERT, which cover the new column.
ALTER TABLE "stead_automation_tokens" ADD COLUMN "expires_at" TIMESTAMPTZ(3);

BEGIN;

-- A brokerage or crypto account can name the cash account that pays for its purchases and receives its sales and
-- income (Trade Republic: securities in Wealth, cash in Cash). Null keeps the cash on the account itself.
ALTER TABLE "stead_accounts" ADD COLUMN "settlement_account_id" UUID;
ALTER TABLE "stead_accounts" ADD CONSTRAINT "stead_accounts_settlement_not_self" CHECK ("settlement_account_id" IS NULL OR "settlement_account_id" <> "account_id");
ALTER TABLE "stead_accounts" ADD CONSTRAINT "stead_accounts_settlement_fkey" FOREIGN KEY ("user_id", "settlement_account_id")
  REFERENCES "stead_accounts"("user_id", "account_id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stead_auth_app') THEN
    GRANT UPDATE ("settlement_account_id") ON public.stead_accounts TO stead_auth_app;
  END IF;
END $$;

COMMIT;

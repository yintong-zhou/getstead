-- Accrual basis: a prepaid expense spread evenly over N months from its booking month.
ALTER TABLE "stead_users" ADD COLUMN "accrual_basis" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "stead_movements"
  ADD COLUMN "spread_months" INTEGER,
  ADD COLUMN "spread_closed_on" DATE,
  ADD CONSTRAINT "stead_movements_spread_months_check" CHECK ("spread_months" IS NULL OR "spread_months" BETWEEN 2 AND 60),
  ADD CONSTRAINT "stead_movements_spread_closed_check" CHECK ("spread_closed_on" IS NULL OR ("spread_months" IS NOT NULL AND "spread_closed_on" >= "booking_date")),
  ADD CONSTRAINT "stead_movements_spread_expense_check" CHECK ("spread_months" IS NULL OR ("amount_cents" < 0 AND "transfer_id" IS NULL));

-- The runtime role gets column privileges one by one (db/grant-runtime.sql). Prisma also sends every
-- static @default column on INSERT, so creating a user writes accrual_basis.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stead_auth_app') THEN
    GRANT INSERT (accrual_basis), UPDATE (accrual_basis) ON public.stead_users TO stead_auth_app;
    GRANT UPDATE (spread_months, spread_closed_on) ON public.stead_movements TO stead_auth_app;
  END IF;
END $$;

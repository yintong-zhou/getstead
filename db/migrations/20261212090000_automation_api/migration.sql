BEGIN;

-- API switch, off by default. Users who already hold tokens keep their automations working.
ALTER TABLE "stead_users" ADD COLUMN "api_enabled" BOOLEAN NOT NULL DEFAULT false;
UPDATE "stead_users" SET "api_enabled" = true WHERE "user_id" IN (SELECT "user_id" FROM "stead_automation_tokens");

-- A suspended token is refused until it is resumed.
ALTER TABLE "stead_automation_tokens" ADD COLUMN "suspended_at" TIMESTAMPTZ(3);

-- Per-user log of automation requests, pruned after 30 days. Codes and ids only: never amounts,
-- descriptions, payloads or IPs. No foreign key on token_id or movement_id: revoking a token
-- (also done by password, 2FA and account changes) must never be blocked by its history.
CREATE TABLE "stead_automation_requests" (
    "request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_id" UUID NOT NULL,
    "token_label" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "method" VARCHAR(8) NOT NULL,
    "route" VARCHAR(64) NOT NULL,
    "status" SMALLINT NOT NULL,
    "code" VARCHAR(64),
    "duration_ms" INTEGER NOT NULL,
    "movement_id" UUID,

    CONSTRAINT "stead_automation_requests_pkey" PRIMARY KEY ("request_id")
);

CREATE INDEX "stead_automation_requests_user_id_created_at_idx" ON "stead_automation_requests"("user_id", "created_at");
CREATE INDEX "stead_automation_requests_user_id_token_id_created_at_idx" ON "stead_automation_requests"("user_id", "token_id", "created_at");
CREATE INDEX "stead_automation_requests_created_at_idx" ON "stead_automation_requests"("created_at");

ALTER TABLE "stead_automation_requests" ADD CONSTRAINT "stead_automation_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "stead_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stead_auth_app') THEN
    -- INSERT too: Prisma sends the column's default when it creates a user (see 20261204090000_users_exclude_cash_insert).
    GRANT INSERT (api_enabled), UPDATE (api_enabled) ON public.stead_users TO stead_auth_app;
    GRANT UPDATE (suspended_at) ON public.stead_automation_tokens TO stead_auth_app;
    GRANT SELECT, INSERT, DELETE ON public.stead_automation_requests TO stead_auth_app;
  END IF;
END $$;

COMMIT;

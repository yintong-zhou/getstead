BEGIN;

-- Personal automation tokens: only the SHA-256 digest of the token is stored.
CREATE TABLE "stead_automation_tokens" (
    "token_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_digest" BYTEA NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "stead_automation_tokens_pkey" PRIMARY KEY ("token_id")
);

CREATE UNIQUE INDEX "stead_automation_tokens_token_digest_key" ON "stead_automation_tokens"("token_digest");
CREATE INDEX "stead_automation_tokens_user_id_idx" ON "stead_automation_tokens"("user_id");

ALTER TABLE "stead_automation_tokens" ADD CONSTRAINT "stead_automation_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "stead_users"("user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'stead_auth_app') THEN
    GRANT SELECT, INSERT, DELETE ON public.stead_automation_tokens TO stead_auth_app;
    GRANT UPDATE (last_used_at) ON public.stead_automation_tokens TO stead_auth_app;
  END IF;
END $$;

COMMIT;

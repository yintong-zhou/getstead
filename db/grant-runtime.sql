BEGIN;

GRANT USAGE ON SCHEMA public TO stead_auth_app;

-- Authentication (M0)
GRANT SELECT ON public.stead_users TO stead_auth_app;
GRANT UPDATE (totp_secret, last_totp_step) ON public.stead_users TO stead_auth_app;
GRANT SELECT, INSERT, DELETE ON public.stead_login_challenges, public.stead_sessions TO stead_auth_app;
GRANT UPDATE (expires_at) ON public.stead_sessions TO stead_auth_app; -- sliding renewal; created_at is never updated
GRANT SELECT, INSERT, UPDATE ON public.stead_auth_limits TO stead_auth_app;
-- Automation tokens: created, listed and revoked by their owner; only the last-use time changes.
GRANT SELECT, INSERT, DELETE ON public.stead_automation_tokens TO stead_auth_app;
GRANT UPDATE (last_used_at, suspended_at) ON public.stead_automation_tokens TO stead_auth_app;
-- Automation request log: written per request, read by its owner, pruned after 30 days.
GRANT SELECT, INSERT, DELETE ON public.stead_automation_requests TO stead_auth_app;

-- Profile (M0 follow-up)
GRANT UPDATE (email, password_hash, display_name, exclude_cash, accrual_basis, api_enabled) ON public.stead_users TO stead_auth_app;

-- Cash flow and budget (M1). Least privilege: no table is TRUNCATE-able, rows that carry history
-- are never DELETEd (movements are voided first; only a voided one can be deleted, which the
-- stead_movements_delete_voided_only trigger enforces; an account or a category is
-- DELETEd only while no movement or template references it, which the RESTRICT foreign keys enforce),
-- and UPDATE is limited to the columns the services actually change.
GRANT SELECT, INSERT ON public.stead_accounts, public.stead_categories, public.stead_movements,
  public.stead_recurring_templates TO stead_auth_app;
GRANT UPDATE (name, type, institution, settlement_account_id, archived_at), DELETE ON public.stead_accounts TO stead_auth_app;
GRANT SELECT, INSERT, UPDATE (image_enc), DELETE ON public.stead_account_logos TO stead_auth_app;
GRANT UPDATE (name, archived_at), DELETE ON public.stead_categories TO stead_auth_app;
GRANT UPDATE (account_id, category_id, booking_date, description_enc, amount_cents, voided_at, transfer_id, transfer_leg,
  spread_months, spread_closed_on) ON public.stead_movements TO stead_auth_app;
GRANT DELETE ON public.stead_movements, public.stead_recurring_templates TO stead_auth_app;
GRANT UPDATE (account_id, category_id, description_enc, amount_cents, end_date, archived_at, deleted_at)
  ON public.stead_recurring_templates TO stead_auth_app;

GRANT SELECT, INSERT, DELETE ON public.stead_transfers, public.stead_recurring_occurrences TO stead_auth_app;
GRANT SELECT, INSERT, UPDATE (category_id), DELETE ON public.stead_category_rules TO stead_auth_app;
GRANT SELECT, INSERT, UPDATE (limit_cents), DELETE ON public.stead_budget_limits TO stead_auth_app;

-- Net worth (M2)
GRANT SELECT, INSERT, UPDATE (balance_cents), DELETE ON public.stead_balance_checks TO stead_auth_app;

-- Investments (M3): identity and ownership columns cannot be changed; history is voided.
-- The one exception is "delete position" (deleteInstrument in server/investments/service.ts): an instrument and its
-- transactions and quotes are removed together, in one user-scoped database transaction. It needs DELETE on both tables.
GRANT SELECT, INSERT, DELETE ON public.stead_instruments, public.stead_investment_transactions TO stead_auth_app;
GRANT SELECT, INSERT ON public.stead_price_quotes TO stead_auth_app;
GRANT UPDATE (name, symbol, isin, kind, archived_at) ON public.stead_instruments TO stead_auth_app;
GRANT UPDATE (account_id, instrument_id, type, trade_date, ordinal, quantity, amount_cents, fees_cents, tax_withheld_cents, voided_at)
  ON public.stead_investment_transactions TO stead_auth_app;
GRANT UPDATE (unit_price), DELETE ON public.stead_price_quotes TO stead_auth_app;
GRANT UPDATE (market_symbol, market_name, market_currency) ON public.stead_instruments TO stead_auth_app;
GRANT SELECT, INSERT ON public.stead_market_price_quotes TO stead_auth_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stead_market_cache, public.stead_market_requests TO stead_auth_app;

-- Property and condominium (M4a): legacy charges can only be read or inserted by backup and restore.
-- Valuations, millesimal tables and schedule links are plain editable records.
GRANT SELECT, INSERT ON public.stead_properties, public.stead_property_valuations, public.stead_condo_tables,
  public.stead_condo_schedules, public.stead_condo_charges TO stead_auth_app;
GRANT UPDATE (name, kind, ownership_bps, mortgage_account_id, sold_on, archived_at, address_enc) ON public.stead_properties TO stead_auth_app;
GRANT UPDATE (value_cents), DELETE ON public.stead_property_valuations TO stead_auth_app;
GRANT UPDATE (label, unit_millesimi, total_millesimi), DELETE ON public.stead_condo_tables TO stead_auth_app;
GRANT DELETE ON public.stead_condo_schedules TO stead_auth_app;
GRANT SELECT, INSERT, DELETE ON public.stead_condo_statements, public.stead_condo_statement_items TO stead_auth_app;
GRANT UPDATE (period_start, period_end, total_cents, adjustment_cents) ON public.stead_condo_statements TO stead_auth_app;
GRANT SELECT, INSERT, UPDATE (name, archived_at) ON public.stead_condo_categories TO stead_auth_app;
-- Utility bills: editable records; the owner and the property of a bill never change.
GRANT SELECT, INSERT, DELETE ON public.stead_utility_bills TO stead_auth_app;
GRANT UPDATE (type, provider, period_start, period_end, due_date, total_cents, raw_material_cents, movement_id)
  ON public.stead_utility_bills TO stead_auth_app;
GRANT SELECT, INSERT ON public.stead_utility_contracts TO stead_auth_app;
GRANT UPDATE (type, provider, unit_price, unit, activation_date, period_start, period_end, duration_months) ON public.stead_utility_contracts TO stead_auth_app;
REVOKE UPDATE (kind, title_enc, due_date, amount_cents, approved_on, table_id, building_total_cents, voided_at, movement_id)
  ON public.stead_condo_charges FROM stead_auth_app;


-- Admin (M5). Users are created with a column list that leaves out `role` (Prisma sends `user_id`,
-- `created_at` and the static defaults `must_change_password` and `exclude_cash` itself), and `role` is never
-- updatable: promotion to admin only happens through the owner CLI on the admin connection.
GRANT INSERT (user_id, email, display_name, password_hash, must_change_password, exclude_cash, accrual_basis, api_enabled, created_at) ON public.stead_users TO stead_auth_app;
GRANT UPDATE (disabled_at, must_change_password, last_login_at) ON public.stead_users TO stead_auth_app;
GRANT SELECT, INSERT, DELETE ON public.stead_event_logs TO stead_auth_app;

-- Public waitlist: the app can only add an entry. It cannot read the list back.
GRANT INSERT ON public.stead_waitlist TO stead_auth_app;

COMMIT;

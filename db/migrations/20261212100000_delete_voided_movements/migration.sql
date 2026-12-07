BEGIN;

-- A voided movement can be deleted for good (Cash flow > history). The runtime role gets DELETE on the
-- table, and this trigger keeps it to voided rows: a live movement can never be deleted, by a bug or by hand.
CREATE FUNCTION "stead_movements_delete_voided_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."voided_at" IS NULL THEN
    RAISE EXCEPTION 'only a voided movement can be deleted' USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END
$$;

CREATE TRIGGER "stead_movements_delete_voided_only" BEFORE DELETE ON "stead_movements"
  FOR EACH ROW EXECUTE FUNCTION "stead_movements_delete_voided_only"();

GRANT DELETE ON "stead_movements" TO stead_auth_app;

COMMIT;

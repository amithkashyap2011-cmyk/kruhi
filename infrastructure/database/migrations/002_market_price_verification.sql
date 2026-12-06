BEGIN;

ALTER TABLE market_prices
  ADD COLUMN IF NOT EXISTS verified_by VARCHAR(254),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by VARCHAR(254),
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS verification_note TEXT;

CREATE TABLE IF NOT EXISTS market_price_verification_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_price_id UUID NOT NULL
    REFERENCES market_prices(id) ON DELETE RESTRICT,
  action VARCHAR(20) NOT NULL
    CHECK (action IN ('approved', 'rejected')),
  previous_status VARCHAR(30) NOT NULL,
  new_status VARCHAR(30) NOT NULL,
  verifier_email VARCHAR(254) NOT NULL,
  review_note TEXT,
  rejection_reason TEXT,
  record_snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT verification_audit_action_status_check CHECK (
    (action = 'approved' AND previous_status = 'pending' AND new_status = 'verified')
    OR
    (action = 'rejected' AND previous_status = 'pending' AND new_status = 'rejected')
  ),
  CONSTRAINT verification_audit_rejection_reason_check CHECK (
    action <> 'rejected' OR length(trim(rejection_reason)) >= 5
  )
);

CREATE INDEX IF NOT EXISTS idx_market_price_verification_audit_record
  ON market_price_verification_audit(market_price_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_market_prices_review_queue
  ON market_prices(verification_status, price_date DESC);

CREATE OR REPLACE FUNCTION prevent_market_price_audit_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Market price verification audit is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_market_price_audit_immutable
  ON market_price_verification_audit;

CREATE TRIGGER trg_market_price_audit_immutable
BEFORE UPDATE OR DELETE ON market_price_verification_audit
FOR EACH ROW EXECUTE FUNCTION prevent_market_price_audit_mutation();

COMMIT;

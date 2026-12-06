BEGIN;

ALTER TABLE market_prices
  ADD COLUMN IF NOT EXISTS verification_method VARCHAR(100),
  ADD COLUMN IF NOT EXISTS verification_policy_version VARCHAR(40),
  ADD COLUMN IF NOT EXISTS verification_evidence_hash CHAR(64),
  ADD COLUMN IF NOT EXISTS verification_checks JSONB;

ALTER TABLE market_price_verification_audit
  ADD COLUMN IF NOT EXISTS actor_type VARCHAR(20) NOT NULL DEFAULT 'admin',
  ADD COLUMN IF NOT EXISTS verification_method VARCHAR(100),
  ADD COLUMN IF NOT EXISTS verification_policy_version VARCHAR(40),
  ADD COLUMN IF NOT EXISTS verification_evidence_hash CHAR(64);

ALTER TABLE market_price_verification_audit
  DROP CONSTRAINT IF EXISTS market_price_verification_audit_action_check;

ALTER TABLE market_price_verification_audit
  ADD CONSTRAINT market_price_verification_audit_action_check
  CHECK (action IN ('approved', 'rejected', 'auto_verified'));

ALTER TABLE market_price_verification_audit
  DROP CONSTRAINT IF EXISTS verification_audit_action_status_check;

ALTER TABLE market_price_verification_audit
  ADD CONSTRAINT verification_audit_action_status_check
  CHECK (
    (
      action IN ('approved', 'auto_verified')
      AND previous_status = 'pending'
      AND new_status = 'verified'
    )
    OR
    (
      action = 'rejected'
      AND previous_status = 'pending'
      AND new_status = 'rejected'
    )
  );

ALTER TABLE market_price_verification_audit
  DROP CONSTRAINT IF EXISTS verification_audit_actor_type_check;

ALTER TABLE market_price_verification_audit
  ADD CONSTRAINT verification_audit_actor_type_check
  CHECK (actor_type IN ('admin', 'system'));

CREATE INDEX IF NOT EXISTS idx_market_prices_verification_method
  ON market_prices(verification_method, verification_status);

COMMIT;

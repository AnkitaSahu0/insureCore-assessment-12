-- =============================================================================
-- InsureCore PostgreSQL Schema — Migration 001
-- Assessment 03 (Insurance Database) & Assessment 07 (Claims Workflow)
-- =============================================================================

-- Note: gen_random_uuid() is built into PostgreSQL 13+ core (no pgcrypto extension required)

-- 1. Users & RBAC
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'POLICYHOLDER',
      'INSURANCE_AGENT',
      'UNDERWRITER',
      'CLAIMS_OFFICER',
      'FINANCE_OFFICER',
      'ADMINISTRATOR'
    )
  ),
  kyc_status TEXT NOT NULL DEFAULT 'UNVERIFIED' CHECK (
    kyc_status IN ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED')
  ),
  national_id_last4 TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- 2. Refresh Tokens with family rotation & revocation
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  family_id UUID NOT NULL,
  user_agent TEXT,
  ip_address TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id ON refresh_tokens(family_id);

-- 3. Insurance Products & Versioned Coverage Rules
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('AUTO', 'PROPERTY', 'HEALTH', 'COMMERCIAL', 'LIFE')),
  description TEXT NOT NULL,
  base_annual_rate NUMERIC(12,2) NOT NULL CHECK (base_annual_rate > 0),
  min_coverage NUMERIC(14,2) NOT NULL CHECK (min_coverage > 0),
  max_coverage NUMERIC(14,2) NOT NULL CHECK (max_coverage >= min_coverage),
  default_deductible NUMERIC(12,2) NOT NULL CHECK (default_deductible >= 0),
  rule_version TEXT NOT NULL DEFAULT '2026.1.0',
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coverage_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  rule_version TEXT NOT NULL,
  risk_multipliers JSONB NOT NULL,
  deductible_options JSONB NOT NULL,
  waiting_period_days INTEGER NOT NULL DEFAULT 0,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  approved_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, rule_version)
);

-- 4. Quotes
CREATE TABLE IF NOT EXISTS quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number TEXT NOT NULL UNIQUE,
  policyholder_id UUID NOT NULL REFERENCES users(id),
  agent_id UUID REFERENCES users(id),
  product_id UUID NOT NULL REFERENCES products(id),
  rule_version TEXT NOT NULL,
  coverage_amount NUMERIC(14,2) NOT NULL CHECK (coverage_amount > 0),
  deductible_amount NUMERIC(12,2) NOT NULL CHECK (deductible_amount >= 0),
  calculated_premium NUMERIC(12,2) NOT NULL CHECK (calculated_premium > 0),
  risk_band TEXT NOT NULL CHECK (risk_band IN ('LOW', 'STANDARD', 'ELEVATED', 'HIGH')),
  risk_inputs JSONB NOT NULL,
  pricing_breakdown JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUOTED' CHECK (
    status IN ('DRAFT', 'QUOTED', 'UNDERWRITING_REVIEW', 'APPROVED', 'BOUND', 'EXPIRED', 'DECLINED')
  ),
  valid_until DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quotes_policyholder ON quotes(policyholder_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);

-- 5. Policies
CREATE TABLE IF NOT EXISTS policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_number TEXT NOT NULL UNIQUE,
  quote_id UUID UNIQUE REFERENCES quotes(id),
  policyholder_id UUID NOT NULL REFERENCES users(id),
  agent_id UUID REFERENCES users(id),
  underwriter_id UUID REFERENCES users(id),
  product_id UUID NOT NULL REFERENCES products(id),
  rule_version TEXT NOT NULL,
  coverage_amount NUMERIC(14,2) NOT NULL CHECK (coverage_amount > 0),
  deductible_amount NUMERIC(12,2) NOT NULL CHECK (deductible_amount >= 0),
  annual_premium NUMERIC(12,2) NOT NULL CHECK (annual_premium > 0),
  effective_date DATE NOT NULL,
  expiry_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('PENDING_PAYMENT', 'ACTIVE', 'ENDORSEMENT_PENDING', 'EXPIRED', 'CANCELLED', 'LAPSED')
  ),
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (expiry_date > effective_date)
);

CREATE INDEX IF NOT EXISTS idx_policies_policyholder ON policies(policyholder_id);
CREATE INDEX IF NOT EXISTS idx_policies_status_dates ON policies(status, effective_date, expiry_date);

-- 6. Insured Parties
CREATE TABLE IF NOT EXISTS insured_parties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  relationship TEXT NOT NULL CHECK (
    relationship IN ('PRIMARY', 'SPOUSE', 'DEPENDENT', 'ADDITIONAL_DRIVER', 'BENEFICIARY', 'BUSINESS_ENTITY')
  ),
  date_of_birth DATE,
  coverage_share_pct NUMERIC(5,2) NOT NULL DEFAULT 100.00 CHECK (coverage_share_pct > 0 AND coverage_share_pct <= 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_insured_parties_policy ON insured_parties(policy_id);

-- 7. Endorsements
CREATE TABLE IF NOT EXISTS endorsements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id),
  reviewed_by UUID REFERENCES users(id),
  endorsement_type TEXT NOT NULL CHECK (
    endorsement_type IN ('COVERAGE_CHANGE', 'DEDUCTIBLE_CHANGE', 'ADD_INSURED_PARTY', 'RISK_DETAIL_UPDATE')
  ),
  reason TEXT NOT NULL,
  changes JSONB NOT NULL,
  premium_delta NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'APPROVED', 'REJECTED', 'APPLIED')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_endorsements_policy ON endorsements(policy_id);

-- 8. Renewals
CREATE TABLE IF NOT EXISTS renewals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  new_policy_id UUID REFERENCES policies(id),
  proposed_effective_date DATE NOT NULL,
  proposed_expiry_date DATE NOT NULL,
  proposed_premium NUMERIC(12,2) NOT NULL CHECK (proposed_premium > 0),
  rule_version TEXT NOT NULL,
  eligibility_notes TEXT,
  status TEXT NOT NULL DEFAULT 'OFFERED' CHECK (
    status IN ('OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_renewals_policy ON renewals(policy_id);

-- 9. Claims (with duplicate-claim prevention via fingerprint & idempotency key)
CREATE TABLE IF NOT EXISTS claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_number TEXT NOT NULL UNIQUE,
  policy_id UUID NOT NULL REFERENCES policies(id),
  claimant_id UUID NOT NULL REFERENCES users(id),
  assigned_officer_id UUID REFERENCES users(id),
  incident_date DATE NOT NULL,
  incident_type TEXT NOT NULL,
  incident_location TEXT NOT NULL,
  description TEXT NOT NULL,
  claimed_amount NUMERIC(14,2) NOT NULL CHECK (claimed_amount > 0),
  approved_amount NUMERIC(14,2) CHECK (approved_amount >= 0),
  deductible_applied NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  idempotency_key TEXT NOT NULL,
  incident_fingerprint TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (
    status IN (
      'SUBMITTED',
      'COMPLETENESS_CHECK',
      'UNDER_REVIEW',
      'APPROVED',
      'REJECTED',
      'APPEALED',
      'SETTLED',
      'CLOSED'
    )
  ),
  completeness_passed BOOLEAN NOT NULL DEFAULT FALSE,
  eligibility_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  anomaly_score NUMERIC(5,2) NOT NULL DEFAULT 0.00,
  anomaly_flags JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (policy_id, idempotency_key),
  UNIQUE (policy_id, incident_fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_claims_policy ON claims(policy_id);
CREATE INDEX IF NOT EXISTS idx_claims_claimant ON claims(claimant_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_officer ON claims(assigned_officer_id);

-- 10. Claim & Policy Documents (Evidence Vault)
CREATE TABLE IF NOT EXISTS claim_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID REFERENCES claims(id) ON DELETE CASCADE,
  policy_id UUID REFERENCES policies(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id),
  document_type TEXT NOT NULL CHECK (
    document_type IN (
      'POLICE_REPORT',
      'MEDICAL_BILL',
      'REPAIR_ESTIMATE',
      'PHOTO_EVIDENCE',
      'ID_PROOF',
      'POLICY_SCHEDULE',
      'APPEAL_BRIEF',
      'OTHER'
    )
  ),
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  checksum_sha256 TEXT NOT NULL,
  scan_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    scan_status IN ('PENDING', 'PROCESSING', 'VERIFIED', 'QUARANTINED')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (claim_id IS NOT NULL OR policy_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_documents_claim ON claim_documents(claim_id);
CREATE INDEX IF NOT EXISTS idx_documents_policy ON claim_documents(policy_id);

-- 11. Claim Assessments (Traceable Review Decisions)
CREATE TABLE IF NOT EXISTS claim_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  assessor_id UUID NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (
    decision IN ('COMPLETENESS_PASS', 'COMPLETENESS_FAIL', 'APPROVE', 'REJECT', 'REFER_UNDERWRITER')
  ),
  recommended_payout NUMERIC(14,2),
  rationale TEXT NOT NULL,
  exclusions_checked BOOLEAN NOT NULL DEFAULT TRUE,
  effective_date_verified BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assessments_claim ON claim_assessments(claim_id);

-- 12. Claim Appeals
CREATE TABLE IF NOT EXISTS claim_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id),
  reviewer_id UUID REFERENCES users(id),
  appeal_reason TEXT NOT NULL,
  supporting_notes TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    status IN ('OPEN', 'UNDER_REVIEW', 'UPHELD', 'OVERTURNED_APPROVED')
  ),
  resolution_notes TEXT,
  revised_payout NUMERIC(14,2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_appeals_claim ON claim_appeals(claim_id);

-- 13. Settlements (Strict Single-Payout Constraint: UNIQUE on claim_id!)
CREATE TABLE IF NOT EXISTS settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id UUID NOT NULL UNIQUE REFERENCES claims(id),
  policy_id UUID NOT NULL REFERENCES policies(id),
  authorized_by UUID NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  gross_approved_amount NUMERIC(14,2) NOT NULL CHECK (gross_approved_amount > 0),
  deductible_subtracted NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (deductible_subtracted >= 0),
  net_payout_amount NUMERIC(14,2) NOT NULL CHECK (net_payout_amount > 0),
  payment_method TEXT NOT NULL DEFAULT 'ACH_SANDBOX' CHECK (
    payment_method IN ('ACH_SANDBOX', 'WIRE_SANDBOX', 'CHECK_SANDBOX')
  ),
  provider_reference TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'INITIATED' CHECK (
    status IN ('INITIATED', 'PROCESSING', 'PAID', 'FAILED', 'REVERSED')
  ),
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_settlements_policy ON settlements(policy_id);

-- 14. Inbound Premium Payments
CREATE TABLE IF NOT EXISTS premium_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id UUID NOT NULL REFERENCES policies(id),
  payer_id UUID NOT NULL REFERENCES users(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  provider_reference TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'PAID' CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Immutable Audit Trail
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  request_id TEXT NOT NULL,
  actor_id UUID REFERENCES users(id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_state JSONB,
  after_state JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);

CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit_logs;
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- 16. Background Jobs & Webhook Events (Reliability & Recovery)
CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (
    status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'DEAD_LETTER')
  ),
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_jobs_status_next_run ON background_jobs(status, next_run_at);

CREATE TABLE IF NOT EXISTS webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  payload JSONB NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, event_id)
);

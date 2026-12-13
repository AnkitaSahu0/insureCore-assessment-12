export type UserRole =
  | "POLICYHOLDER"
  | "INSURANCE_AGENT"
  | "UNDERWRITER"
  | "CLAIMS_OFFICER"
  | "FINANCE_OFFICER"
  | "ADMINISTRATOR";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  kycStatus: string;
  nationalIdLast4?: string | null;
  phone?: string | null;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: "AUTO" | "PROPERTY" | "HEALTH" | "COMMERCIAL" | "LIFE";
  description: string;
  base_annual_rate: string;
  min_coverage: string;
  max_coverage: string;
  default_deductible: string;
  rule_version: string;
  exclusions: string[];
  required_evidence: string[];
  waiting_period_days?: number;
  deductible_options?: number[];
}

export interface Quote {
  id: string;
  quote_number: string;
  policyholder_id: string;
  policyholder_name?: string;
  policyholder_email?: string;
  product_id: string;
  product_code?: string;
  product_name?: string;
  product_category?: string;
  rule_version: string;
  coverage_amount: string;
  deductible_amount: string;
  calculated_premium: string;
  risk_band: "LOW" | "STANDARD" | "ELEVATED" | "HIGH";
  status: string;
  valid_until: string;
  created_at: string;
}

export interface Policy {
  id: string;
  policy_number: string;
  policyholder_id: string;
  policyholder_name?: string;
  policyholder_email?: string;
  product_id: string;
  product_code?: string;
  product_name?: string;
  product_category?: string;
  rule_version: string;
  coverage_amount: string;
  deductible_amount: string;
  annual_premium: string;
  effective_date: string;
  expiry_date: string;
  status: string;
  exclusions: string[];
  version: number;
  created_at: string;
}

export interface Claim {
  id: string;
  claim_number: string;
  policy_id: string;
  policy_number?: string;
  product_name?: string;
  product_category?: string;
  claimant_id: string;
  claimant_name?: string;
  assigned_officer_name?: string | null;
  incident_date: string;
  incident_type: string;
  incident_location: string;
  description: string;
  claimed_amount: string;
  approved_amount: string | null;
  deductible_applied: string;
  coverage_amount?: string;
  status: string;
  completeness_passed: boolean;
  anomaly_score: string;
  anomaly_flags: string[];
  version: number;
  created_at: string;
}

export interface ClaimDocument {
  id: string;
  claim_id: string | null;
  policy_id: string | null;
  claim_number?: string | null;
  policy_number?: string | null;
  uploaded_by_name?: string;
  document_type: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  checksum_sha256: string;
  scan_status: string;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  request_id: string;
  actor_id: string | null;
  actor_email?: string | null;
  actor_name?: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  before_state: unknown;
  after_state: unknown;
  ip_address: string | null;
  created_at: string;
}

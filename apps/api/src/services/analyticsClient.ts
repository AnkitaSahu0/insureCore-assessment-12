import { env } from "../config/env.js";
import { logger } from "../lib/logger.js";

export interface PricingRequest {
  product_code: string;
  category: "AUTO" | "PROPERTY" | "HEALTH" | "COMMERCIAL" | "LIFE";
  rule_version: string;
  coverage_amount: number;
  deductible_amount: number;
  age_band: "UNDER_25" | "25_TO_34" | "35_TO_54" | "55_TO_69" | "70_PLUS";
  prior_claims_count: number;
  location_tier: "TIER_1" | "TIER_2" | "TIER_3";
  safety_discount: boolean;
  term_months?: number;
}

export interface PricingResult {
  product_code: string;
  category: string;
  rule_version: string;
  risk_band: "LOW" | "STANDARD" | "ELEVATED" | "HIGH";
  annual_premium: string;
  term_premium: string;
  monthly_equivalent: string;
  requires_underwriter_review: boolean;
  breakdown: Record<string, string>;
  source: "fastapi" | "local-fallback";
}

export interface EligibilityInput {
  policy_status: string;
  effective_date: string;
  expiry_date: string;
  incident_date: string;
  waiting_period_days: number;
  coverage_amount: number;
  deductible_amount: number;
  claimed_amount: number;
  incident_type: string;
  description: string;
  policy_exclusions: string[];
  prior_approved_total: number;
}

export interface EligibilityResult {
  eligible: boolean;
  reasons: string[];
  matched_exclusions: string[];
  remaining_coverage_limit: string;
  deductible_applied: string;
  max_payable_amount: string;
  recommended_net_payout: string;
}

async function fetchWithTimeoutAndRetry<T>(
  url: string,
  init: RequestInit,
  requestId: string,
  retries = 1
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-request-id": requestId,
          ...(init.headers || {}),
        },
      });
      clearTimeout(timer);
      if (res.status >= 500 && attempt < retries) {
        continue;
      }
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Analytics HTTP ${res.status}: ${text}`);
      }
      return (await res.json()) as T;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) continue;
    }
  }
  throw lastErr;
}

function localPricingFallback(req: PricingRequest): PricingResult {
  const rates: Record<string, number> = {
    AUTO: 14.5,
    PROPERTY: 4.8,
    HEALTH: 28.0,
    COMMERCIAL: 11.25,
    LIFE: 2.4,
  };
  const ageMults: Record<string, number> = {
    UNDER_25: 1.35,
    "25_TO_34": 1.05,
    "35_TO_54": 0.95,
    "55_TO_69": 1.12,
    "70_PLUS": 1.3,
  };
  const locMults: Record<string, number> = { TIER_1: 1.12, TIER_2: 1.0, TIER_3: 0.92 };
  const base = (req.coverage_amount / 1000) * (rates[req.category] ?? 10);
  const ageMult = ageMults[req.age_band] ?? 1;
  const claimsMult = 1 + req.prior_claims_count * 0.14;
  const locMult = locMults[req.location_tier] ?? 1;
  const dedDiscount =
    req.deductible_amount >= 5000
      ? 0.24
      : req.deductible_amount >= 2500
      ? 0.18
      : req.deductible_amount >= 1000
      ? 0.11
      : req.deductible_amount >= 500
      ? 0.05
      : 0;
  const safetyDiscount = req.safety_discount ? 0.06 : 0;
  const subtotal = Math.max(
    Number((base * ageMult * claimsMult * locMult * (1 - dedDiscount) * (1 - safetyDiscount)).toFixed(2)),
    120
  );
  const adminFee = req.rule_version === "2026.2.0" ? 38 : 35;
  const taxRate = req.rule_version === "2026.2.0" ? 0.0675 : 0.065;
  const tax = Number((subtotal * taxRate).toFixed(2));
  const annual = Number((subtotal + adminFee + tax).toFixed(2));
  const termMonths = req.term_months ?? 12;
  const termPrem = Number((annual * (termMonths / 12)).toFixed(2));
  const score = ageMult * claimsMult * locMult;
  const riskBand = score < 0.98 ? "LOW" : score <= 1.2 ? "STANDARD" : score <= 1.55 ? "ELEVATED" : "HIGH";

  return {
    product_code: req.product_code,
    category: req.category,
    rule_version: req.rule_version,
    risk_band: riskBand,
    annual_premium: annual.toFixed(2),
    term_premium: termPrem.toFixed(2),
    monthly_equivalent: (annual / 12).toFixed(2),
    requires_underwriter_review:
      riskBand === "HIGH" || req.coverage_amount >= 1000000 || req.prior_claims_count >= 3,
    breakdown: {
      base_coverage_charge: base.toFixed(2),
      subtotal_before_fees: subtotal.toFixed(2),
      admin_fee: adminFee.toFixed(2),
      tax_amount: tax.toFixed(2),
      annual_premium: annual.toFixed(2),
    },
    source: "local-fallback",
  };
}

function localEligibilityFallback(req: EligibilityInput): EligibilityResult {
  const reasons: string[] = [];
  const matched: string[] = [];
  if (!["ACTIVE", "ENDORSEMENT_PENDING"].includes(req.policy_status)) {
    reasons.push(`Policy status '${req.policy_status}' is not active for loss coverage.`);
  }
  if (req.incident_date < req.effective_date) {
    reasons.push(`Incident date ${req.incident_date} predates policy effective date ${req.effective_date}.`);
  }
  if (req.incident_date > req.expiry_date) {
    reasons.push(`Incident date ${req.incident_date} occurred after policy expiry date ${req.expiry_date}.`);
  }
  const haystack = `${req.incident_type} ${req.description}`.toLowerCase();
  for (const ex of req.policy_exclusions) {
    if (ex && haystack.includes(ex.toLowerCase())) {
      matched.push(ex);
    }
  }
  if (matched.length > 0) {
    reasons.push(`Claim matches policy exclusion(s): ${matched.join(", ")}.`);
  }
  const remaining = Math.max(req.coverage_amount - req.prior_approved_total, 0);
  if (remaining <= 0) {
    reasons.push("Policy aggregate coverage limit has been exhausted.");
  }
  if (req.claimed_amount <= req.deductible_amount) {
    reasons.push(`Claimed amount (${req.claimed_amount.toFixed(2)}) does not exceed deductible.`);
  }
  const net = Math.max(Math.min(req.claimed_amount, remaining) - req.deductible_amount, 0);
  return {
    eligible: reasons.length === 0,
    reasons,
    matched_exclusions: matched,
    remaining_coverage_limit: remaining.toFixed(2),
    deductible_applied: req.deductible_amount.toFixed(2),
    max_payable_amount: net.toFixed(2),
    recommended_net_payout: reasons.length === 0 ? net.toFixed(2) : "0.00",
  };
}

export async function calculateQuoteViaAnalytics(
  payload: PricingRequest,
  requestId: string
): Promise<PricingResult> {
  try {
    const res = await fetchWithTimeoutAndRetry<Omit<PricingResult, "source">>(
      `${env.analyticsUrl}/v1/pricing/calculate`,
      { method: "POST", body: JSON.stringify(payload) },
      requestId
    );
    return { ...res, source: "fastapi" };
  } catch (err) {
    logger.warn("analytics_pricing_fallback", {
      requestId,
      reason: err instanceof Error ? err.message : String(err),
    });
    return localPricingFallback(payload);
  }
}

export async function evaluateEligibilityViaAnalytics(
  payload: EligibilityInput,
  requestId: string
): Promise<EligibilityResult> {
  try {
    return await fetchWithTimeoutAndRetry<EligibilityResult>(
      `${env.analyticsUrl}/v1/eligibility/evaluate`,
      { method: "POST", body: JSON.stringify(payload) },
      requestId
    );
  } catch (err) {
    logger.warn("analytics_eligibility_fallback", {
      requestId,
      reason: err instanceof Error ? err.message : String(err),
    });
    return localEligibilityFallback(payload);
  }
}

export async function scoreAnomalyViaAnalytics(
  payload: {
    claim_id: string;
    claimed_amount: number;
    coverage_amount: number;
    days_since_inception: number;
    prior_claims_on_policy: number;
    documents_count: number;
  },
  requestId: string
): Promise<{ anomaly_score: string; risk_tier: string; flags: string[] }> {
  try {
    return await fetchWithTimeoutAndRetry(
      `${env.analyticsUrl}/v1/claims/anomaly`,
      { method: "POST", body: JSON.stringify(payload) },
      requestId
    );
  } catch {
    const flags: string[] = [];
    let score = 0;
    if (payload.claimed_amount / payload.coverage_amount >= 0.85) {
      score += 35;
      flags.push("HIGH_COVERAGE_UTILIZATION_GE_85PCT");
    }
    if (payload.days_since_inception >= 0 && payload.days_since_inception <= 14) {
      score += 28;
      flags.push("EARLY_LOSS_WITHIN_14_DAYS_OF_INCEPTION");
    }
    if (payload.prior_claims_on_policy >= 2) {
      score += 22;
      flags.push("MULTIPLE_PRIOR_CLAIMS_ON_POLICY");
    }
    return {
      anomaly_score: Math.min(score, 100).toFixed(2),
      risk_tier: score >= 60 ? "HIGH_ATTENTION" : score >= 30 ? "MODERATE_ATTENTION" : "NORMAL",
      flags,
    };
  }
}

export async function summarizeAnalyticsViaService(claims: unknown[], requestId: string) {
  try {
    return await fetchWithTimeoutAndRetry(
      `${env.analyticsUrl}/v1/analytics/summary`,
      { method: "POST", body: JSON.stringify({ claims }) },
      requestId
    );
  } catch {
    return null;
  }
}

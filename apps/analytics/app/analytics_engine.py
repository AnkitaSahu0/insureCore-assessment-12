"""Advisory claims analytics, SLA processing metrics, and anomaly scoring (non-automated)."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
from statistics import median
from typing import Optional

from pydantic import BaseModel, Field

from .pricing_engine import quantize_money


class ClaimRecordInput(BaseModel):
    claim_id: str
    policy_id: str
    product_category: str
    status: str
    claimed_amount: Decimal = Field(..., ge=Decimal("0"))
    approved_amount: Optional[Decimal] = None
    coverage_amount: Decimal = Field(..., gt=Decimal("0"))
    policy_effective_date: str
    incident_date: str
    created_at: str
    settled_at: Optional[str] = None
    prior_policy_claims: int = Field(default=0, ge=0)


class AnomalyEvaluationRequest(BaseModel):
    claim_id: str
    claimed_amount: Decimal = Field(..., gt=Decimal("0"))
    coverage_amount: Decimal = Field(..., gt=Decimal("0"))
    days_since_inception: int
    prior_claims_on_policy: int = Field(default=0, ge=0)
    documents_count: int = Field(default=0, ge=0)


class AnomalyEvaluationResponse(BaseModel):
    claim_id: str
    anomaly_score: str
    risk_tier: str
    flags: list[str]
    advisory_only: bool = True
    automated_underwriting: bool = False


def evaluate_claim_anomaly(req: AnomalyEvaluationRequest) -> AnomalyEvaluationResponse:
    score = Decimal("0.00")
    flags: list[str] = []

    ratio = req.claimed_amount / req.coverage_amount
    if ratio >= Decimal("0.85"):
        score += Decimal("35.00")
        flags.append("HIGH_COVERAGE_UTILIZATION_GE_85PCT")
    elif ratio >= Decimal("0.60"):
        score += Decimal("18.00")
        flags.append("ELEVATED_COVERAGE_UTILIZATION_GE_60PCT")

    if 0 <= req.days_since_inception <= 14:
        score += Decimal("28.00")
        flags.append("EARLY_LOSS_WITHIN_14_DAYS_OF_INCEPTION")

    if req.prior_claims_on_policy >= 2:
        score += Decimal("22.00")
        flags.append("MULTIPLE_PRIOR_CLAIMS_ON_POLICY")

    if req.documents_count == 0:
        score += Decimal("15.00")
        flags.append("NO_SUPPORTING_EVIDENCE_ATTACHED")

    capped_score = min(score, Decimal("100.00"))
    if capped_score >= Decimal("60.00"):
        tier = "HIGH_ATTENTION"
    elif capped_score >= Decimal("30.00"):
        tier = "MODERATE_ATTENTION"
    else:
        tier = "NORMAL"

    return AnomalyEvaluationResponse(
        claim_id=req.claim_id,
        anomaly_score=f"{quantize_money(capped_score):.2f}",
        risk_tier=tier,
        flags=flags,
        advisory_only=True,
        automated_underwriting=False,
    )


class AnalyticsSummaryRequest(BaseModel):
    claims: list[ClaimRecordInput] = Field(default_factory=list)


class CategoryBreakdown(BaseModel):
    category: str
    claim_count: int
    total_claimed: str
    total_approved: str
    avg_claim_amount: str


class AnalyticsSummaryResponse(BaseModel):
    total_claims: int
    total_claimed_amount: str
    total_approved_amount: str
    approval_rate_pct: str
    avg_processing_hours: float
    median_processing_hours: float
    flagged_anomaly_count: int
    by_status: dict[str, int]
    by_category: list[CategoryBreakdown]
    advisory_only: bool = True
    automated_underwriting: bool = False
    disclaimer: str = (
        "Advisory synthetic analytics only. All underwriting, claim approval, and settlement "
        "decisions require explicit human authorization."
    )


def build_analytics_summary(req: AnalyticsSummaryRequest) -> AnalyticsSummaryResponse:
    claims = req.claims
    if not claims:
        return AnalyticsSummaryResponse(
            total_claims=0,
            total_claimed_amount="0.00",
            total_approved_amount="0.00",
            approval_rate_pct="0.00",
            avg_processing_hours=0.0,
            median_processing_hours=0.0,
            flagged_anomaly_count=0,
            by_status={},
            by_category=[],
        )

    status_counts = Counter(c.status for c in claims)
    total_claimed = sum((c.claimed_amount for c in claims), Decimal("0.00"))
    total_approved = sum((c.approved_amount or Decimal("0.00") for c in claims), Decimal("0.00"))

    decided = [c for c in claims if c.status in ("APPROVED", "SETTLED", "CLOSED", "REJECTED")]
    approved = [c for c in claims if c.status in ("APPROVED", "SETTLED", "CLOSED") and (c.approved_amount or 0) > 0]
    approval_rate = (
        (Decimal(len(approved)) / Decimal(len(decided))) * Decimal("100.00")
        if decided
        else Decimal("0.00")
    )

    durations_hours: list[float] = []
    flagged = 0
    cat_buckets: dict[str, list[ClaimRecordInput]] = defaultdict(list)

    for c in claims:
        cat_buckets[c.product_category].append(c)
        if c.settled_at:
            try:
                start = datetime.fromisoformat(c.created_at.replace("Z", "+00:00"))
                end = datetime.fromisoformat(c.settled_at.replace("Z", "+00:00"))
                diff_h = max((end - start).total_seconds() / 3600.0, 0.1)
                durations_hours.append(round(diff_h, 2))
            except ValueError:
                pass

        try:
            eff = datetime.fromisoformat(c.policy_effective_date[:10])
            inc = datetime.fromisoformat(c.incident_date[:10])
            days_in = (inc - eff).days
        except ValueError:
            days_in = 30

        anom = evaluate_claim_anomaly(
            AnomalyEvaluationRequest(
                claim_id=c.claim_id,
                claimed_amount=c.claimed_amount,
                coverage_amount=c.coverage_amount,
                days_since_inception=days_in,
                prior_claims_on_policy=c.prior_policy_claims,
                documents_count=1,
            )
        )
        if Decimal(anom.anomaly_score) >= Decimal("30.00"):
            flagged += 1

    avg_h = round(sum(durations_hours) / len(durations_hours), 2) if durations_hours else 0.0
    med_h = round(float(median(durations_hours)), 2) if durations_hours else 0.0

    by_category: list[CategoryBreakdown] = []
    for cat, items in sorted(cat_buckets.items()):
        cat_claimed = sum((i.claimed_amount for i in items), Decimal("0.00"))
        cat_approved = sum((i.approved_amount or Decimal("0.00") for i in items), Decimal("0.00"))
        avg_amt = cat_claimed / Decimal(len(items))
        by_category.append(
            CategoryBreakdown(
                category=cat,
                claim_count=len(items),
                total_claimed=f"{quantize_money(cat_claimed):.2f}",
                total_approved=f"{quantize_money(cat_approved):.2f}",
                avg_claim_amount=f"{quantize_money(avg_amt):.2f}",
            )
        )

    return AnalyticsSummaryResponse(
        total_claims=len(claims),
        total_claimed_amount=f"{quantize_money(total_claimed):.2f}",
        total_approved_amount=f"{quantize_money(total_approved):.2f}",
        approval_rate_pct=f"{quantize_money(approval_rate):.2f}",
        avg_processing_hours=avg_h,
        median_processing_hours=med_h,
        flagged_anomaly_count=flagged,
        by_status=dict(status_counts),
        by_category=by_category,
    )

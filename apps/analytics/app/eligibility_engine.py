"""Deterministic claim eligibility, date window, exclusion, and payout cap checks."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, Field

from .pricing_engine import quantize_money


class EligibilityRequest(BaseModel):
    policy_status: Literal[
        "PENDING_PAYMENT", "ACTIVE", "ENDORSEMENT_PENDING", "EXPIRED", "CANCELLED", "LAPSED"
    ]
    effective_date: date
    expiry_date: date
    incident_date: date
    waiting_period_days: int = Field(default=0, ge=0, le=365)
    coverage_amount: Decimal = Field(..., gt=Decimal("0"))
    deductible_amount: Decimal = Field(..., ge=Decimal("0"))
    claimed_amount: Decimal = Field(..., gt=Decimal("0"))
    incident_type: str = Field(..., min_length=2, max_length=100)
    description: str = Field(..., min_length=5, max_length=2000)
    policy_exclusions: list[str] = Field(default_factory=list)
    prior_approved_total: Decimal = Field(default=Decimal("0.00"), ge=Decimal("0"))


class EligibilityResponse(BaseModel):
    eligible: bool
    reasons: list[str]
    matched_exclusions: list[str]
    remaining_coverage_limit: str
    deductible_applied: str
    max_payable_amount: str
    recommended_net_payout: str


def evaluate_claim_eligibility(req: EligibilityRequest) -> EligibilityResponse:
    reasons: list[str] = []
    matched_exclusions: list[str] = []

    if req.policy_status not in ("ACTIVE", "ENDORSEMENT_PENDING"):
        reasons.append(f"Policy status '{req.policy_status}' is not active for loss coverage.")

    if req.incident_date < req.effective_date:
        reasons.append(
            f"Incident date {req.incident_date.isoformat()} predates policy effective date {req.effective_date.isoformat()}."
        )
    if req.incident_date > req.expiry_date:
        reasons.append(
            f"Incident date {req.incident_date.isoformat()} occurred after policy expiry date {req.expiry_date.isoformat()}."
        )

    days_since_inception = (req.incident_date - req.effective_date).days
    if 0 <= days_since_inception < req.waiting_period_days:
        reasons.append(
            f"Incident occurred {days_since_inception} days after inception, within the {req.waiting_period_days}-day waiting period."
        )

    haystack = f"{req.incident_type} {req.description}".lower()
    for excl in req.policy_exclusions:
        excl_clean = excl.strip().lower()
        if excl_clean and excl_clean in haystack:
            matched_exclusions.append(excl)
    if matched_exclusions:
        reasons.append(f"Claim matches policy exclusion(s): {', '.join(matched_exclusions)}.")

    remaining_limit = max(req.coverage_amount - req.prior_approved_total, Decimal("0.00"))
    if remaining_limit <= Decimal("0.00"):
        reasons.append("Policy aggregate coverage limit has been exhausted.")

    capped_gross = min(req.claimed_amount, remaining_limit)
    net_after_deductible = max(capped_gross - req.deductible_amount, Decimal("0.00"))

    if req.claimed_amount <= req.deductible_amount:
        reasons.append(
            f"Claimed amount ({req.claimed_amount:.2f}) does not exceed deductible ({req.deductible_amount:.2f})."
        )

    return EligibilityResponse(
        eligible=len(reasons) == 0,
        reasons=reasons,
        matched_exclusions=matched_exclusions,
        remaining_coverage_limit=f"{quantize_money(remaining_limit):.2f}",
        deductible_applied=f"{quantize_money(req.deductible_amount):.2f}",
        max_payable_amount=f"{quantize_money(net_after_deductible):.2f}",
        recommended_net_payout=f"{quantize_money(net_after_deductible):.2f}" if len(reasons) == 0 else "0.00",
    )

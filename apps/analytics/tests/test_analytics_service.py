from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.pricing_engine import QuoteCalculationRequest, calculate_quote_premium
from app.eligibility_engine import EligibilityRequest, evaluate_claim_eligibility

client = TestClient(app)


def test_decimal_pricing_accuracy_and_rule_versioning():
    req = QuoteCalculationRequest(
        product_code="AUTO-PRIME",
        category="AUTO",
        rule_version="2026.1.0",
        coverage_amount=Decimal("100000"),
        deductible_amount=Decimal("1000"),
        age_band="35_TO_54",
        prior_claims_count=0,
        location_tier="TIER_2",
        safety_discount=False,
    )
    res = calculate_quote_premium(req)
    # base = 100 * 14.50 = 1450.00; age 0.95 -> 1377.50; ded 11% off -> 1225.975 -> 1225.98
    assert res.breakdown.base_coverage_charge == "1450.00"
    assert res.breakdown.subtotal_before_fees == "1225.98"
    assert res.risk_band == "LOW"
    assert res.requires_underwriter_review is False

    # Rule version 2026.2.0 changes rate & tax
    req_v2 = req.model_copy(update={"rule_version": "2026.2.0"})
    res_v2 = calculate_quote_premium(req_v2)
    assert res_v2.annual_premium != res.annual_premium


def test_invalid_rule_version_rejected():
    resp = client.post(
        "/v1/pricing/calculate",
        json={
            "product_code": "AUTO-PRIME",
            "category": "AUTO",
            "rule_version": "1999.0.0",
            "coverage_amount": "50000",
            "deductible_amount": "500",
        },
    )
    assert resp.status_code == 422


def test_eligibility_date_boundaries_and_exclusions():
    # Valid claim inside effective window
    ok = evaluate_claim_eligibility(
        EligibilityRequest(
            policy_status="ACTIVE",
            effective_date=date(2026, 1, 1),
            expiry_date=date(2026, 12, 31),
            incident_date=date(2026, 6, 15),
            waiting_period_days=14,
            coverage_amount=Decimal("50000"),
            deductible_amount=Decimal("500"),
            claimed_amount=Decimal("4500"),
            incident_type="Collision",
            description="Rear bumper damage at traffic junction.",
            policy_exclusions=["commercial racing", "intentional damage"],
            prior_approved_total=Decimal("0"),
        )
    )
    assert ok.eligible is True
    assert ok.recommended_net_payout == "4000.00"

    # Incident after expiry
    expired = evaluate_claim_eligibility(
        EligibilityRequest(
            policy_status="ACTIVE",
            effective_date=date(2026, 1, 1),
            expiry_date=date(2026, 6, 1),
            incident_date=date(2026, 6, 2),
            coverage_amount=Decimal("50000"),
            deductible_amount=Decimal("500"),
            claimed_amount=Decimal("4500"),
            incident_type="Collision",
            description="Rear bumper damage.",
            policy_exclusions=[],
        )
    )
    assert expired.eligible is False
    assert any("after policy expiry" in r for r in expired.reasons)

    # Exclusion match
    excluded = evaluate_claim_eligibility(
        EligibilityRequest(
            policy_status="ACTIVE",
            effective_date=date(2026, 1, 1),
            expiry_date=date(2026, 12, 31),
            incident_date=date(2026, 3, 1),
            coverage_amount=Decimal("50000"),
            deductible_amount=Decimal("500"),
            claimed_amount=Decimal("4500"),
            incident_type="Track Incident",
            description="Damage occurred during commercial racing event.",
            policy_exclusions=["commercial racing"],
        )
    )
    assert excluded.eligible is False
    assert excluded.matched_exclusions == ["commercial racing"]


def test_analytics_summary_and_advisory_guardrail():
    resp = client.post(
        "/v1/analytics/summary",
        json={
            "claims": [
                {
                    "claim_id": "c1",
                    "policy_id": "p1",
                    "product_category": "AUTO",
                    "status": "SETTLED",
                    "claimed_amount": "4500.00",
                    "approved_amount": "4000.00",
                    "coverage_amount": "50000.00",
                    "policy_effective_date": "2026-01-01",
                    "incident_date": "2026-03-10",
                    "created_at": "2026-03-11T10:00:00Z",
                    "settled_at": "2026-03-12T10:00:00Z",
                    "prior_policy_claims": 0,
                },
                {
                    "claim_id": "c2",
                    "policy_id": "p2",
                    "product_category": "PROPERTY",
                    "status": "UNDER_REVIEW",
                    "claimed_amount": "90000.00",
                    "approved_amount": None,
                    "coverage_amount": "100000.00",
                    "policy_effective_date": "2026-03-01",
                    "incident_date": "2026-03-05",
                    "created_at": "2026-03-06T08:00:00Z",
                    "settled_at": None,
                    "prior_policy_claims": 2,
                },
            ]
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_claims"] == 2
    assert data["advisory_only"] is True
    assert data["automated_underwriting"] is False
    assert data["flagged_anomaly_count"] == 1
    assert data["avg_processing_hours"] == 24.0


def test_pricing_benchmark_endpoint():
    resp = client.get("/v1/analytics/benchmark?iterations=100")
    assert resp.status_code == 200
    assert resp.json()["iterations"] == 100

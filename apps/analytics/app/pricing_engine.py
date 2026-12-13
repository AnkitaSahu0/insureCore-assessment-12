"""Configurable Decimal-based insurance pricing and rule-versioned rating engine."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from pydantic import BaseModel, Field, field_validator

TWO_PLACES = Decimal("0.01")
FOUR_PLACES = Decimal("0.0001")

RULE_VERSIONS: dict[str, dict] = {
    "2026.1.0": {
        "effective_from": "2026-01-01",
        "admin_fee": Decimal("35.00"),
        "tax_rate": Decimal("0.0650"),
        "category_base_per_1000": {
            "AUTO": Decimal("14.50"),
            "PROPERTY": Decimal("4.80"),
            "HEALTH": Decimal("28.00"),
            "COMMERCIAL": Decimal("11.25"),
            "LIFE": Decimal("2.40"),
        },
        "deductible_discounts": {
            Decimal("250.00"): Decimal("0.00"),
            Decimal("500.00"): Decimal("0.05"),
            Decimal("1000.00"): Decimal("0.11"),
            Decimal("2500.00"): Decimal("0.18"),
            Decimal("5000.00"): Decimal("0.24"),
        },
        "age_band_multipliers": {
            "UNDER_25": Decimal("1.35"),
            "25_TO_34": Decimal("1.05"),
            "35_TO_54": Decimal("0.95"),
            "55_TO_69": Decimal("1.12"),
            "70_PLUS": Decimal("1.30"),
        },
    },
    "2026.2.0": {
        "effective_from": "2026-07-01",
        "admin_fee": Decimal("38.00"),
        "tax_rate": Decimal("0.0675"),
        "category_base_per_1000": {
            "AUTO": Decimal("15.10"),
            "PROPERTY": Decimal("5.05"),
            "HEALTH": Decimal("29.20"),
            "COMMERCIAL": Decimal("11.80"),
            "LIFE": Decimal("2.35"),
        },
        "deductible_discounts": {
            Decimal("250.00"): Decimal("0.00"),
            Decimal("500.00"): Decimal("0.05"),
            Decimal("1000.00"): Decimal("0.12"),
            Decimal("2500.00"): Decimal("0.19"),
            Decimal("5000.00"): Decimal("0.25"),
        },
        "age_band_multipliers": {
            "UNDER_25": Decimal("1.32"),
            "25_TO_34": Decimal("1.04"),
            "35_TO_54": Decimal("0.94"),
            "55_TO_69": Decimal("1.10"),
            "70_PLUS": Decimal("1.28"),
        },
    },
}


def quantize_money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


class QuoteCalculationRequest(BaseModel):
    product_code: str = Field(..., min_length=2, max_length=40)
    category: Literal["AUTO", "PROPERTY", "HEALTH", "COMMERCIAL", "LIFE"]
    rule_version: str = Field(default="2026.1.0")
    coverage_amount: Decimal = Field(..., gt=Decimal("0"), le=Decimal("25000000"))
    deductible_amount: Decimal = Field(..., ge=Decimal("0"), le=Decimal("100000"))
    age_band: Literal["UNDER_25", "25_TO_34", "35_TO_54", "55_TO_69", "70_PLUS"] = "35_TO_54"
    prior_claims_count: int = Field(default=0, ge=0, le=20)
    location_tier: Literal["TIER_1", "TIER_2", "TIER_3"] = "TIER_2"
    safety_discount: bool = False
    term_months: int = Field(default=12, ge=1, le=36)

    @field_validator("rule_version")
    @classmethod
    def validate_rule_version(cls, v: str) -> str:
        if v not in RULE_VERSIONS:
            raise ValueError(f"Unsupported rule_version '{v}'. Supported: {sorted(RULE_VERSIONS.keys())}")
        return v


class QuoteBreakdown(BaseModel):
    base_coverage_charge: str
    age_multiplier: str
    claims_surcharge_multiplier: str
    location_multiplier: str
    deductible_discount_rate: str
    safety_discount_rate: str
    subtotal_before_fees: str
    admin_fee: str
    tax_amount: str
    annual_premium: str
    term_premium: str


class QuoteCalculationResponse(BaseModel):
    product_code: str
    category: str
    rule_version: str
    risk_band: Literal["LOW", "STANDARD", "ELEVATED", "HIGH"]
    annual_premium: str
    term_premium: str
    monthly_equivalent: str
    requires_underwriter_review: bool
    breakdown: QuoteBreakdown


def _resolve_deductible_discount(deductible: Decimal, table: dict[Decimal, Decimal]) -> Decimal:
    matched = Decimal("0.00")
    for threshold, discount in sorted(table.items()):
        if deductible >= threshold:
            matched = discount
    return matched


def calculate_quote_premium(req: QuoteCalculationRequest) -> QuoteCalculationResponse:
    rules = RULE_VERSIONS[req.rule_version]
    rate_per_1000: Decimal = rules["category_base_per_1000"][req.category]
    base_charge = (req.coverage_amount / Decimal("1000")) * rate_per_1000

    age_mult: Decimal = rules["age_band_multipliers"][req.age_band]
    claims_surcharge = Decimal("1.00") + (Decimal(req.prior_claims_count) * Decimal("0.14"))
    location_mult = {
        "TIER_1": Decimal("1.12"),
        "TIER_2": Decimal("1.00"),
        "TIER_3": Decimal("0.92"),
    }[req.location_tier]

    deductible_discount = _resolve_deductible_discount(
        req.deductible_amount, rules["deductible_discounts"]
    )
    safety_discount_rate = Decimal("0.06") if req.safety_discount else Decimal("0.00")

    gross = base_charge * age_mult * claims_surcharge * location_mult
    discounted = gross * (Decimal("1.00") - deductible_discount) * (Decimal("1.00") - safety_discount_rate)
    subtotal = quantize_money(max(discounted, Decimal("120.00")))

    admin_fee: Decimal = rules["admin_fee"]
    tax_amount = quantize_money(subtotal * rules["tax_rate"])
    annual_premium = quantize_money(subtotal + admin_fee + tax_amount)
    term_premium = quantize_money(annual_premium * (Decimal(req.term_months) / Decimal("12")))
    monthly_equivalent = quantize_money(annual_premium / Decimal("12"))

    risk_score = (age_mult * claims_surcharge * location_mult).quantize(FOUR_PLACES)
    if risk_score < Decimal("0.98"):
        risk_band: Literal["LOW", "STANDARD", "ELEVATED", "HIGH"] = "LOW"
    elif risk_score <= Decimal("1.20"):
        risk_band = "STANDARD"
    elif risk_score <= Decimal("1.55"):
        risk_band = "ELEVATED"
    else:
        risk_band = "HIGH"

    requires_uw = (
        risk_band == "HIGH"
        or req.coverage_amount >= Decimal("1000000")
        or req.prior_claims_count >= 3
    )

    return QuoteCalculationResponse(
        product_code=req.product_code,
        category=req.category,
        rule_version=req.rule_version,
        risk_band=risk_band,
        annual_premium=f"{annual_premium:.2f}",
        term_premium=f"{term_premium:.2f}",
        monthly_equivalent=f"{monthly_equivalent:.2f}",
        requires_underwriter_review=requires_uw,
        breakdown=QuoteBreakdown(
            base_coverage_charge=f"{quantize_money(base_charge):.2f}",
            age_multiplier=f"{age_mult:.2f}",
            claims_surcharge_multiplier=f"{claims_surcharge:.2f}",
            location_multiplier=f"{location_mult:.2f}",
            deductible_discount_rate=f"{deductible_discount:.2f}",
            safety_discount_rate=f"{safety_discount_rate:.2f}",
            subtotal_before_fees=f"{subtotal:.2f}",
            admin_fee=f"{admin_fee:.2f}",
            tax_amount=f"{tax_amount:.2f}",
            annual_premium=f"{annual_premium:.2f}",
            term_premium=f"{term_premium:.2f}",
        ),
    )


class EndorsementDeltaRequest(BaseModel):
    current_annual_premium: Decimal = Field(..., gt=Decimal("0"))
    current_coverage: Decimal = Field(..., gt=Decimal("0"))
    new_coverage: Decimal = Field(..., gt=Decimal("0"))
    current_deductible: Decimal = Field(..., ge=Decimal("0"))
    new_deductible: Decimal = Field(..., ge=Decimal("0"))
    days_remaining: int = Field(..., ge=1, le=366)
    term_days: int = Field(default=365, ge=1, le=366)


class EndorsementDeltaResponse(BaseModel):
    new_annual_premium: str
    annual_delta: str
    prorated_delta: str


def calculate_endorsement_delta(req: EndorsementDeltaRequest) -> EndorsementDeltaResponse:
    coverage_ratio = req.new_coverage / req.current_coverage
    ded_diff = req.new_deductible - req.current_deductible
    deductible_factor = Decimal("1.00") - min(max(ded_diff / Decimal("20000"), Decimal("-0.15")), Decimal("0.15"))
    new_annual = quantize_money(max(req.current_annual_premium * coverage_ratio * deductible_factor, Decimal("120.00")))
    annual_delta = quantize_money(new_annual - req.current_annual_premium)
    prorated_delta = quantize_money(annual_delta * (Decimal(req.days_remaining) / Decimal(req.term_days)))
    return EndorsementDeltaResponse(
        new_annual_premium=f"{new_annual:.2f}",
        annual_delta=f"{annual_delta:.2f}",
        prorated_delta=f"{prorated_delta:.2f}",
    )

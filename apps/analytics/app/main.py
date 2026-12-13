"""FastAPI application for InsureCore Premium, Eligibility & Claims Analytics."""

from __future__ import annotations

import logging
import time
import uuid
from decimal import Decimal

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .analytics_engine import (
    AnalyticsSummaryRequest,
    AnalyticsSummaryResponse,
    AnomalyEvaluationRequest,
    AnomalyEvaluationResponse,
    build_analytics_summary,
    evaluate_claim_anomaly,
)
from .eligibility_engine import (
    EligibilityRequest,
    EligibilityResponse,
    evaluate_claim_eligibility,
)
from .pricing_engine import (
    RULE_VERSIONS,
    EndorsementDeltaRequest,
    EndorsementDeltaResponse,
    QuoteCalculationRequest,
    QuoteCalculationResponse,
    calculate_endorsement_delta,
    calculate_quote_premium,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("insurecore.analytics")

app = FastAPI(
    title="InsureCore Analytics & Pricing Engine",
    version="1.0.0",
    description="Decimal-accurate rating, policy eligibility, and advisory claims analytics service.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def add_request_id_and_timing(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    start = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        logger.exception("Unhandled error on request_id=%s path=%s", request_id, request.url.path)
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "INTERNAL_ERROR", "message": "Analytics service error", "requestId": request_id}},
        )
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["x-request-id"] = request_id
    response.headers["x-response-time-ms"] = str(elapsed_ms)
    return response


@app.get("/health")
def health():
    return {"status": "ok", "service": "insurecore-analytics", "rule_versions": sorted(RULE_VERSIONS.keys())}


@app.get("/ready")
def ready():
    return {"status": "ready", "service": "insurecore-analytics"}


@app.get("/v1/pricing/rules")
def list_rule_versions():
    return {
        "rule_versions": {
            ver: {
                "effective_from": cfg["effective_from"],
                "admin_fee": str(cfg["admin_fee"]),
                "tax_rate": str(cfg["tax_rate"]),
                "category_base_per_1000": {k: str(v) for k, v in cfg["category_base_per_1000"].items()},
            }
            for ver, cfg in RULE_VERSIONS.items()
        }
    }


@app.post("/v1/pricing/calculate", response_model=QuoteCalculationResponse)
def price_quote(payload: QuoteCalculationRequest):
    return calculate_quote_premium(payload)


@app.post("/v1/pricing/endorsement-delta", response_model=EndorsementDeltaResponse)
def endorsement_delta(payload: EndorsementDeltaRequest):
    return calculate_endorsement_delta(payload)


@app.post("/v1/eligibility/evaluate", response_model=EligibilityResponse)
def check_eligibility(payload: EligibilityRequest):
    return evaluate_claim_eligibility(payload)


@app.post("/v1/claims/anomaly", response_model=AnomalyEvaluationResponse)
def score_anomaly(payload: AnomalyEvaluationRequest):
    return evaluate_claim_anomaly(payload)


@app.post("/v1/analytics/summary", response_model=AnalyticsSummaryResponse)
def analytics_summary(payload: AnalyticsSummaryRequest):
    return build_analytics_summary(payload)


@app.get("/v1/analytics/benchmark")
def benchmark_pricing_engine(iterations: int = 500):
    iterations = max(10, min(iterations, 5000))
    sample = QuoteCalculationRequest(
        product_code="AUTO-PRIME",
        category="AUTO",
        rule_version="2026.1.0",
        coverage_amount=Decimal("100000"),
        deductible_amount=Decimal("1000"),
        age_band="35_TO_54",
        prior_claims_count=1,
        location_tier="TIER_2",
        safety_discount=True,
    )
    t0 = time.perf_counter()
    for _ in range(iterations):
        calculate_quote_premium(sample)
    elapsed_ms = (time.perf_counter() - t0) * 1000
    return {
        "iterations": iterations,
        "total_ms": round(elapsed_ms, 3),
        "avg_us_per_quote": round((elapsed_ms * 1000) / iterations, 2),
    }

# Assessment 15 — Incident Simulation & Response Runbook

## Incident 1: Duplicate Claim Settlement Attempt
- **Symptom**: Finance client retries `POST /api/v1/claims/:id/settle` with a new `idempotencyKey` after a network timeout.
- **Guardrails**:
  1. `SELECT ... FROM claims WHERE id = $1 FOR UPDATE` serializes concurrent settlement requests.
  2. Business gate requires `claim.status === 'APPROVED'`.
  3. PostgreSQL `UNIQUE (claim_id)` on `settlements` blocks any second disbursement at the storage layer.
- **Outcome**: Returns `HTTP 409 CLAIM_ALREADY_SETTLED` without charging the payment sandbox twice.

## Incident 2: Incorrect Premium Calculation / Floating-Point Drift
- **Symptom**: Rounding discrepancy between quote preview and bound policy annual premium.
- **Mitigation**: All currency math in `apps/analytics/app/pricing_engine.py` uses Python `decimal.Decimal` with explicit `ROUND_HALF_UP` quantization (`0.01`) and pinned `rule_version` (`2026.1.0`, `2026.2.0`).

## Incident 3: Claim Submitted Without Required Evidence
- **Symptom**: Claims Officer attempts to pass completeness check on a claim with 0 documents.
- **Mitigation**: `POST /api/v1/claims/:id/completeness` queries `claim_documents` inside the transaction and rejects `passed: true` with `HTTP 422 EVIDENCE_MISSING`.

## Incident 4: Unauthorized Cross-Customer Document Access
- **Symptom**: Policyholder B guesses Policyholder A's document UUID or policy UUID.
- **Mitigation**: Every `GET /policies/:id`, `GET /claims/:id`, `POST /documents/:id/signed-url`, and `GET /documents/:id/download` verifies record ownership (`policyholder_id === req.user.id` / `claimant_id === req.user.id`) server-side and returns `HTTP 403 FORBIDDEN`.

## Incident 5: Failed Claim / Background Job Recovery
- **Symptom**: Document scan or notification job fails due to transient downstream outage.
- **Recovery**: Jobs transition `QUEUED -> PROCESSING -> FAILED -> DEAD_LETTER` after `max_attempts`. Administrators inspect `/admin` and invoke `POST /api/v1/admin/jobs/:id/retry` for controlled replay.

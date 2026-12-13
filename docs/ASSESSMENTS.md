# InsureCore — 15 Mandatory Assessments Traceability Matrix

| # | Assessment | Implementation Location | Verification |
|---|------------|-------------------------|--------------|
| 01 | Insurance Frontend | `apps/web/src/app/*` (23 responsive Next.js App Router pages) | `npm run test:web` + `npm run build` |
| 02 | Insurance Backend APIs | `apps/api/src/routes/*` (Quotes, Policies, Endorsements, Renewals, Claims, Appeals, Settlements) | `npm run test:api` |
| 03 | Insurance Database | `database/migrations/001_init.sql` + `apps/api/src/db/seed.ts` | Trigger + Unique constraints tested |
| 04 | Insurance Access Security | `apps/api/src/middleware/auth.ts`, `auth.ts`, `documents.ts` (JWT rotation, RBAC, signed URLs) | `apps/api/tests/api.test.ts` |
| 05 | Python Premium & Eligibility Engine | `apps/analytics/app/pricing_engine.py`, `eligibility_engine.py` | `pytest` (Decimal & boundary checks) |
| 06 | FastAPI Claims Analytics | `apps/analytics/app/analytics_engine.py` (`advisory_only: true`, `automated_underwriting: false`) | `pytest` + `/analytics` page |
| 07 | Claims Workflow Engine | `apps/api/src/routes/claims.ts` (`FOR UPDATE`, version lock, idempotency) | `apps/api/tests/api.test.ts` |
| 08 | Insurance Integrations | `apps/api/src/services/integrationsService.ts`, `webhooks.ts` (HMAC payment, storage, KYC, notify) | Webhook HMAC + replay tests |
| 09 | Docker Insurance Stack | `docker-compose.yml`, 4 `Dockerfile`s, `infra/nginx/nginx.conf` | `docker compose config` / CI build |
| 10 | Git Change Governance | `.github/CODEOWNERS`, `.github/PULL_REQUEST_TEMPLATE.md` | PR governance rules |
| 11 | Insurance CI/CD | `.github/workflows/ci.yml` | GitHub Actions workflow |
| 12 | Claims & Policy Testing | `apps/api/tests/api.test.ts`, `apps/analytics/tests/test_analytics_service.py` | All suites run & passing |
| 13 | Insurance API Documentation | `docs/openapi.yaml`, `/api/v1/docs`, `docs/postman/InsureCore.postman_collection.json` | Swagger UI live |
| 14 | Insurance Deployment | `infra/nginx/nginx.conf`, `infra/scripts/backup.ps1`, `infra/scripts/restore-drill.mjs` | Restore drill script verified |
| 15 | Incident Simulation | `docs/INCIDENT_RUNBOOK.md`, `POST /api/v1/admin/incidents/simulate`, `/admin` UI | Verified in API + UI |

## Disclosed Sandboxes & Mocks
- Payment disbursements (`ACH_SANDBOX`, `WIRE_SANDBOX`, `CHECK_SANDBOX`), KYC verification (`IDENTITY_VERIFICATION_MODE=sandbox`), and email/SMS notifications (`NOTIFICATION_MODE=sandbox`) are deterministic synthetic sandboxes.
- No real payments, identity records, or medical/financial data are processed.

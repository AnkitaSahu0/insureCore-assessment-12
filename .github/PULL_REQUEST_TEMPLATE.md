## Issue / Ticket Traceability
- Issue ID: `INS-____`
- Assessment Scope: (e.g., Assessment 05 / Assessment 07)

## Change Summary
- Describe the business or engineering change.

## Governance Checklist (Assessment 10)
- [ ] Rating / eligibility rule changes include version bump (`rule_version`) and Decimal unit tests.
- [ ] Database migrations are backward-compatible and tested against clean schema + seed.
- [ ] Server-side authorization & Zod validation enforced for all modified endpoints.
- [ ] No secrets, PII, or credentials committed.
- [ ] Automated test suites (`pytest`, `vitest`, `tsc`) pass locally.

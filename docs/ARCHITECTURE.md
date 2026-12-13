# InsureCore Architecture & Design Decisions

## 1. System Architecture Diagram
```mermaid
flowchart LR
  User["Browser / Client"] -->|HTTPS / TLS| Nginx["Nginx Reverse Proxy"]
  Nginx -->|"/*"| Web["Next.js 15 App Router (:3000)"]
  Nginx -->|"/api/v1/*"| API["Express.js Business API (:4000)"]
  API -->|"Decimal Pricing, Eligibility & Analytics"| Analytics["Python FastAPI Service (:8000)"]
  API -->|"Transactions & State"| PG[("PostgreSQL 16 / PGlite")]
  API -->|"Async Jobs"| Redis[("Redis 7 / BullMQ")]
  Redis --> Worker["Document & Webhook Worker"]
  Worker --> PG
```

## 2. Database Entity-Relationship Diagram
```mermaid
erDiagram
  USERS ||--o{ QUOTES : requests
  USERS ||--o{ POLICIES : holds
  PRODUCTS ||--o{ COVERAGE_RULES : versions
  PRODUCTS ||--o{ QUOTES : prices
  QUOTES ||--o| POLICIES : binds_to
  POLICIES ||--o{ INSURED_PARTIES : covers
  POLICIES ||--o{ ENDORSEMENTS : modifies
  POLICIES ||--o{ RENEWALS : renews
  POLICIES ||--o{ CLAIMS : incurs
  CLAIMS ||--o{ CLAIM_DOCUMENTS : attaches
  CLAIMS ||--o{ CLAIM_ASSESSMENTS : reviewed_by
  CLAIMS ||--o{ CLAIM_APPEALS : disputed_via
  CLAIMS ||--o| SETTLEMENTS : paid_once
```

## 3. Claim Submission & Single-Payout Data Flow
```mermaid
sequenceDiagram
  participant C as Claimant (Next.js)
  participant A as Express API
  participant F as FastAPI Engine
  participant D as PostgreSQL
  C->>A: POST /api/v1/claims (idempotencyKey)
  A->>D: Check (policy_id, idempotency_key)
  A->>F: POST /v1/eligibility/evaluate
  F-->>A: eligible + matched_exclusions + net cap
  A->>D: TX: INSERT claims (UNIQUE incident_fingerprint) + audit_logs
  Note over A,D: Finance Settlement Lock
  A->>D: BEGIN + SELECT claim FOR UPDATE
  A->>D: Verify status === 'APPROVED' & UNIQUE(claim_id) in settlements
  A->>D: INSERT settlements + UPDATE claims SET status='SETTLED' + COMMIT
```

## 4. Service Boundaries & Trade-Offs
- **PostgreSQL (`apps/api` + `database/migrations`)** owns all authoritative transactional business entities (`users`, `policies`, `claims`, `settlements`, `audit_logs`).
- **FastAPI (`apps/analytics`)** owns stateless Decimal rating schedules, policy eligibility calculation, and advisory synthetic anomaly/SLA reporting—zero duplicate database ownership.
- **Embedded Local Mode vs Container Stack**: In Docker/production, `USE_EMBEDDED_PG=false` and `USE_EMBEDDED_QUEUE=false` connect to PostgreSQL 16 + Redis 7/BullMQ. For zero-dependency local Windows development without Docker/Postgres installed, `@electric-sql/pglite` executes genuine PostgreSQL SQL, triggers, and transactions persisted to `./data/pgdata`, and `background_jobs` handles durable job retries.

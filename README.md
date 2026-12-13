# InsureCore — Digital Insurance Policy, Underwriting & Claims Platform

InsureCore is a full-stack insurance policy, underwriting, and claims management platform built with **Next.js 15 (App Router, TypeScript, Tailwind CSS, TanStack Query, Zod)**, **Express.js (TypeScript)**, **Python 3 FastAPI (Decimal pricing & advisory analytics)**, **PostgreSQL**, **Redis/BullMQ**, and **Docker**.

## Prerequisites
- **Node.js** `>= 22` & `npm`
- **Python** `>= 3.11` (`fastapi`, `pydantic`, `uvicorn`, `httpx`, `pytest`)
- Optional for containerized deployment: **Docker** & **Docker Compose** (for local Windows runs without Docker/Postgres, InsureCore automatically runs embedded PostgreSQL via PGlite persisted to `./data/pgdata` and a DB-backed retry queue).

## Quick Start (Local Development)
1. Install Node dependencies & Python packages:
   ```bash
   npm install
   pip install -r apps/analytics/requirements.txt
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
3. Run migrations & synthetic seed:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. Launch all services (FastAPI `:8000`, Express API `:4000`, Next.js `:3000`):
   ```bash
   npm run dev
   ```
5. Open:
   - Frontend: `http://localhost:3000`
   - Swagger API Docs: `http://localhost:4000/api/v1/docs`
   - FastAPI Docs: `http://localhost:8000/docs`

## Running Automated Tests
```bash
npm run test:analytics   # Python pytest + FastAPI TestClient
npm run test:api         # Vitest + Supertest (Auth, RBAC, Concurrency, Double-Payout Guards)
npm run test:web         # Vitest + React Testing Library
npm run lint             # TypeScript strict typecheck across API, Worker & Web
node infra/scripts/restore-drill.mjs
```

## Docker Production Stack
```bash
docker compose up --build -d
```

## Documentation
- [Architecture, ER & Data-Flow Diagrams](docs/ARCHITECTURE.md)
- [15 Assessments Matrix & Sandbox Disclosure](docs/ASSESSMENTS.md)
- [Incident Simulation Runbook](docs/INCIDENT_RUNBOOK.md)
- [OpenAPI 3.1 Contract](docs/openapi.yaml)
- [Postman Collection](docs/postman/InsureCore.postman_collection.json)
